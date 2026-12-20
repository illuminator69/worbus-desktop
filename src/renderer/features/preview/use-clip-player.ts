import type { LbBotClip, LbBotClipAudio, LbBotResult } from '/@/shared/types/lbbot-types';

import isElectron from 'is-electron';
import {
    createContext,
    createElement,
    ReactNode,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
    useSyncExternalStore,
} from 'react';

import { notePauseRequest, notePlayRequest } from '/@/renderer/features/hub/utils/play-request';
import { isRemoteSessionActive } from '/@/renderer/features/hub/utils/remote-queue';
import { useHubAnnounces } from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { whenEnginePaused } from '/@/renderer/features/player/utils/engine-paused';
import {
    CLIP_IDLE,
    type ClipEvent,
    clipGain,
    clipIdentity,
    type ClipIdentity,
    clipListIdentity,
    clipOffered,
    clipOutcome,
    clipPausesMain,
    type ClipState,
    clipTooShort,
    findOutcome,
    nextClipState,
    playingIdentity,
    resumeAllowed,
} from '/@/renderer/features/preview/clip-logic';
import { usePreviewAvailable } from '/@/renderer/features/preview/hooks/use-preview';
import { useRadioStore } from '/@/renderer/features/radio/hooks/use-radio-player';
import { useHubStore, usePlayerStore, useSettingsStore } from '/@/renderer/store';
import { logger } from '/@/renderer/utils/logger';
import { PlayerStatus, PlayerType } from '/@/shared/types/types';

/**
 * Clips, stage B (design §4): one local clip player per album page, outside the queue.
 *
 * The bytes come from the main process (`lbbot-clip-audio`, the bearer stays there) and play on an
 * `<audio>` from a Blob URL that belongs to this page and is dropped when it closes. Nothing here
 * touches the queue, a saved queue, a cast session, a scrobble or a hub frame of its own.
 *
 * The main player's hand-off is spike D0's, measured on both engines: when this device is the active
 * one and playing, pause it through the local store only (`notePauseRequest` then `mediaPause`, so a
 * pause never routes to another device), start the clip once the engine has faded out (Ruling 5, at
 * most 500 ms), and on the clip's end or stop give it back (`notePlayRequest` then `mediaPlay`) only if
 * the clip paused it, it is still paused, and no other device has the session. The hub sees one
 * paused and one playing report per run of clips (correction 1: they are real), never a queue change.
 * The main player starting for any other reason, or another device taking the session, stops the
 * clip and resumes nothing.
 */

const lbBot = isElectron() ? window.api?.lbBot : null;

/** Ruling 5: the longest a clip waits for the main player's fade to finish. */
const ENGINE_PAUSE_CAP_MS = 500;

export interface ClipTrack extends ClipIdentity {
    album: string;
    artist: string;
    durationMs?: number;
    title: string;
}

// A find answering 404 is an lb-bot without the route: no clips on this server for the rest of the
// session (stage A's contract), on every album page.
let noClipsHere = false;
const noClipsListeners = new Set<() => void>();
const markNoClipsHere = () => {
    if (noClipsHere) return;
    noClipsHere = true;
    for (const listener of noClipsListeners) listener();
};
const subscribeNoClips = (listener: () => void) => {
    noClipsListeners.add(listener);
    return () => noClipsListeners.delete(listener);
};
export const useNoClipsHere = (): boolean =>
    useSyncExternalStore(subscribeNoClips, () => noClipsHere);

export interface ClipPlayer {
    /** How many rows the page's track list has. */
    count: number;
    play: (row: number) => void;
    /** Play clips: every row's clip in order; while it runs, Stop clips. */
    playAll: () => void;
    /** The clip's state. Its `progress` is not kept current here (review Q5): read it with
     *  `useClipProgress`, so only the playing row's ring re-renders as the clip plays. */
    state: ClipState;
    stop: () => void;
}

const ClipPlayerContext = createContext<ClipPlayer | null>(null);

/** The page's clip player, or null outside an album page that provides one. */
export const useClipPlayer = (): ClipPlayer | null => useContext(ClipPlayerContext);

/** The playing clip's position, 0 to 1, apart from the page's clip state (review Q5). */
interface ProgressStore {
    get: () => number;
    set: (value: number) => void;
    subscribe: (listener: () => void) => () => void;
}

const createProgressStore = (): ProgressStore => {
    let value = 0;
    const listeners = new Set<() => void>();
    return {
        get: () => value,
        set: (next) => {
            if (next === value) return;
            value = next;
            for (const listener of listeners) listener();
        },
        subscribe: (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
};

const IDLE_PROGRESS = createProgressStore();
const ClipProgressContext = createContext<ProgressStore>(IDLE_PROGRESS);

/** The playing clip's progress (0 to 1). Only the playing row's ring reads it. */
export const useClipProgress = (): number => {
    const store = useContext(ClipProgressContext);
    return useSyncExternalStore(store.subscribe, store.get);
};

/** The full-length preview is not there (it wins), the hub announces both clip routes, and no find in
 *  this session has answered 404. Whether a page should read what its clips need (the gaps box's
 *  tracklist, for the lengths) before it provides a clip player. */
export const useClipsAvailable = (): boolean => {
    const fullPreview = usePreviewAvailable();
    const findRoute = useHubAnnounces('GET /lb/clip');
    const audioRoute = useHubAnnounces('GET /lb/clip/audio');
    const none = useNoClipsHere();
    return clipOffered({ audioRoute, findRoute, fullPreview, noClipsHere: none });
};

/**
 * Whether this page's rows offer clips (design §4.2 MEANING): a clip player is provided and clips are
 * available (`useClipsAvailable`).
 */
export const useClipsOffered = (): boolean => {
    const provided = useClipPlayer() !== null;
    const available = useClipsAvailable();
    return provided && available;
};

/** What the main player plays now: the radio stream while radio is active, else the queue entry. */
const playingNow = () =>
    playingIdentity({
        radioStreamUrl: useRadioStore.getState().currentStreamUrl,
        songId: usePlayerStore.getState().getCurrentSong()?._uniqueId,
    });

/** Whether a clip pauses the main player now (`clipPausesMain`): this device's own web or mpv audio,
 *  playing, with no other device active. DLNA and jukebox playback is left alone (Ruling 18). */
const mainPlayingHere = () =>
    clipPausesMain({
        engine: useSettingsStore.getState().playback.type,
        playing: usePlayerStore.getState().player.status === PlayerStatus.PLAYING,
        remote: isRemoteSessionActive(),
    });

/** The app's volume and mute on the clip's element, as the main player has them (Ruling 18). */
const applyGain = (el: HTMLAudioElement) => {
    const { muted, volume } = usePlayerStore.getState().player;
    const gain = clipGain({ muted, volume });
    el.volume = gain.volume;
    el.muted = gain.muted;
};

interface ClipElement {
    abort: AbortController;
    el: HTMLAudioElement;
    url: string;
}

const failedFind = (): LbBotResult<LbBotClip> => ({ data: null, error: '', ok: false, status: 0 });

const useClipController = (
    tracks: readonly (ClipTrack | null)[],
): { player: ClipPlayer; progress: ProgressStore; reset: () => void } => {
    const [state, setState] = useState<ClipState>(CLIP_IDLE);
    const [progress] = useState(createProgressStore);
    /** The queue entry or radio stream the clip paused (review Q1, R2): the music comes back only to it. */
    const pausedSongRef = useRef<string | undefined>(undefined);
    const stateRef = useRef<ClipState>(CLIP_IDLE);
    const tracksRef = useRef(tracks);
    tracksRef.current = tracks;
    const elementRef = useRef<ClipElement | null>(null);
    /** The wait for the main player's fade, started with the pause it waits on. */
    const enginePausedRef = useRef<Promise<void>>(Promise.resolve());

    const releaseElement = useCallback(() => {
        const current = elementRef.current;
        if (!current) return;
        elementRef.current = null;
        // Listeners first: emptying `src` fires an `error` of its own.
        current.abort.abort();
        current.el.pause();
        current.el.removeAttribute('src');
        current.el.load();
        URL.revokeObjectURL(current.url);
    }, []);

    // `dispatch` and `load` call each other; the ref breaks the cycle.
    const loadRef = useRef<(row: number, token: number) => Promise<void>>(async () => {});

    const dispatch = useCallback(
        (event: ClipEvent) => {
            const step = nextClipState(stateRef.current, event);
            if (step.state === stateRef.current && !step.stopAudio) return;
            // Before any store call below: their subscribers read this.
            stateRef.current = step.state;
            if (step.stopAudio) releaseElement();
            if (step.pauseMain) {
                pausedSongRef.current = playingNow();
                enginePausedRef.current = whenEnginePaused(ENGINE_PAUSE_CAP_MS);
                notePauseRequest();
                usePlayerStore.getState().mediaPause();
            }
            if (step.resumeMain) {
                const player = usePlayerStore.getState();
                const allowed = resumeAllowed(
                    { songId: pausedSongRef.current },
                    {
                        remote: isRemoteSessionActive(),
                        songId: playingNow(),
                        status: player.player.status,
                    },
                );
                pausedSongRef.current = undefined;
                if (allowed) {
                    notePlayRequest();
                    player.mediaPlay();
                }
            }
            progress.set(step.state.phase === 'playing' ? step.state.progress : 0);
            // A progress tick moves only the ring (review Q5); the page's state is left alone.
            if (event.type !== 'progress') setState(step.state);
            if (step.load) void loadRef.current(step.load.row, step.load.token);
        },
        [releaseElement, progress],
    );

    loadRef.current = async (row: number, token: number) => {
        // Still this tap's clip: a later tap moved the token, a stop or the main player starting left
        // the phase idle with the same token.
        const current = () => {
            const now = stateRef.current;
            return now.token === token && (now.phase === 'loading' || now.phase === 'playing');
        };
        const track = tracksRef.current[row];
        if (!lbBot || !track) {
            dispatch({ outcome: 'none', token, type: 'answer' });
            return;
        }
        const find = await lbBot
            .clipFind({
                album: track.album,
                artist: track.artist,
                durationMs: track.durationMs,
                ...clipIdentity(track),
                title: track.title,
            })
            .catch(failedFind);
        if (!current()) return;
        const first = findOutcome(find);
        if (first === 'noClipsHere') markNoClipsHere();
        if (first !== 'fetch') {
            dispatch({ outcome: first, token, type: 'answer' });
            return;
        }
        const audio: LbBotClipAudio = await lbBot
            .clipAudio(find.data!.id)
            .catch(() => ({ ok: false, status: 0 }));
        if (!current()) return;
        const outcome = clipOutcome(find, audio);
        if (outcome !== 'play') {
            if (outcome === 'failed')
                logger.warn('Clip arrived but cannot be played', {
                    audio: {
                        status: audio.status,
                        tooLarge: audio.tooLarge,
                        truncated: audio.truncated,
                    },
                });
            dispatch({ outcome, token, type: 'answer' });
            return;
        }

        // B-524: found, and its bytes are here: only now does the main player pause (a row with no
        // clip, or a check that failed, never touched it).
        dispatch({ mainPlaying: mainPlayingHere(), token, type: 'willPlay' });
        if (!current()) return;

        const url = URL.createObjectURL(
            new Blob([audio.bytes as BlobPart], { type: audio.mime || 'audio/mpeg' }),
        );
        const el = new Audio();
        el.preload = 'auto';
        el.src = url;
        const abort = new AbortController();
        elementRef.current = { abort, el, url };
        const findSeconds = find.data!.seconds;
        const on = (type: string, handler: () => void) =>
            el.addEventListener(type, handler, { signal: abort.signal });
        on('timeupdate', () => {
            const length =
                Number.isFinite(el.duration) && el.duration > 0 ? el.duration : findSeconds;
            if (length > 0)
                dispatch({ progress: el.currentTime / length, token, type: 'progress' });
        });
        on('ended', () => dispatch({ token, type: 'ended' }));
        on('error', () => {
            logger.warn('Clip did not decode', { code: el.error?.code });
            dispatch({ token, type: 'decodeFailed' });
        });
        on('loadedmetadata', () => {
            // Ruling 8, on every clip: main checks the bytes against the hub's Content-Length, but the
            // hub computes that from the body it buffered, so a clip cut short before the hub arrives
            // whole-looking. The decoded length against the find's 30 s catches both.
            if (clipTooShort(el.duration, findSeconds)) {
                logger.warn('Clip shorter than its find says', {
                    duration: el.duration,
                    findSeconds,
                });
                dispatch({ token, type: 'decodeFailed' });
            }
        });

        // Ruling 7: on the web engine the clip goes to the main player's output device; with mpv (its
        // devices are mpv's names, not sink ids) it plays on the system default. Volume is the store's,
        // as a linear gain, and the app's mute is honoured, on both (Ruling 18).
        const playback = useSettingsStore.getState().playback;
        if (playback.type === PlayerType.WEB && playback.audioDeviceId && 'setSinkId' in el) {
            await (el as HTMLAudioElement & { setSinkId: (id: string) => Promise<void> })
                .setSinkId(playback.audioDeviceId)
                .catch((error: unknown) => logger.warn('Clip output device not set', { error }));
        }
        applyGain(el);

        await enginePausedRef.current;
        if (!current()) return;
        try {
            await el.play();
        } catch (error) {
            if (!current()) return;
            logger.warn('Clip would not play', { error });
            dispatch({ token, type: 'decodeFailed' });
            return;
        }
        dispatch({ token, type: 'started' });
    };

    // The main player starting for any reason that is not the clip's own resume (which happens after
    // the state is idle, so it reads as nothing here): stop, resume nothing. A media key, MPRIS, the
    // player bar, a transfer to this device.
    useEffect(
        () =>
            usePlayerStore.subscribe((now, before) => {
                // The app's mute and volume follow onto a playing clip, as onto the main player.
                const element = elementRef.current;
                if (
                    element &&
                    (now.player.muted !== before.player.muted ||
                        now.player.volume !== before.player.volume)
                ) {
                    applyGain(element.el);
                }
                if (
                    now.player.status === PlayerStatus.PLAYING &&
                    before.player.status !== PlayerStatus.PLAYING
                ) {
                    dispatch({ type: 'mainStarted' });
                }
            }),
        [dispatch],
    );

    // Another device taking the session during a clip: its transfer carries the position the clip
    // paused at (spike D0), so nothing is resumed here.
    useEffect(
        () =>
            useHubStore.subscribe((now, before) => {
                if (
                    now.activeDeviceId !== before.activeDeviceId &&
                    now.activeDeviceId !== null &&
                    now.activeDeviceId !== now.myDeviceId
                ) {
                    dispatch({ type: 'mainStarted' });
                }
            }),
        [dispatch],
    );

    const play = useCallback(
        (row: number) => dispatch({ mainPlaying: mainPlayingHere(), row, type: 'tap' }),
        [dispatch],
    );
    const playAll = useCallback(
        () =>
            dispatch({
                count: tracksRef.current.length,
                mainPlaying: mainPlayingHere(),
                type: 'playAll',
            }),
        [dispatch],
    );
    const stop = useCallback(() => dispatch({ type: 'stop' }), [dispatch]);
    const reset = useCallback(() => dispatch({ type: 'reset' }), [dispatch]);

    // Leaving (design §4.2 LIFECYCLE). The window minimized or hidden to the tray: main tells us
    // (Ruling 4), and the clip stops and gives the music back. The window closing for good unloads
    // the page: the clip's element and its bytes are dropped, and nothing is resumed into an app
    // that is going away.
    useEffect(() => window.api?.browser?.onWentAway?.(stop), [stop]);
    useEffect(() => {
        window.addEventListener('pagehide', releaseElement);
        return () => window.removeEventListener('pagehide', releaseElement);
    }, [releaseElement]);

    const count = tracks.length;
    const player = useMemo(
        () => ({ count, play, playAll, state, stop }),
        [count, play, playAll, state, stop],
    );
    return { player, progress, reset };
};

/**
 * Provides the page's clip player. `tracks` is the track list in row order (a row is its index); a
 * different list (another edition, another album on the same route) resets it, since its rows mean
 * other tracks (review Q2). Clips stopping being offered (the full-length preview arriving, the hub
 * or lb-bot losing the routes) resets it too, or a playing clip would lose its controls (review Q9).
 *
 * Gaps and clips (D1): a page whose list changes while its rows keep their meaning (the gaps box: a
 * landed track's row is emptied in place, a length arrives) names the list by `listKey`, and only a
 * new key resets. A null row has no clip ("No clip of this track"; Play clips walks past it).
 */
export const ClipPlayerProvider = ({
    children,
    listKey,
    tracks,
}: {
    children: ReactNode;
    listKey?: string;
    tracks: readonly (ClipTrack | null)[];
}) => {
    const { player, progress, reset } = useClipController(tracks);
    const identity = clipListIdentity(listKey, tracks);
    useEffect(() => reset, [reset, identity]);
    const available = useClipsAvailable();
    useEffect(() => {
        if (!available) reset();
    }, [available, reset]);
    return createElement(
        ClipPlayerContext.Provider,
        { value: player },
        createElement(ClipProgressContext.Provider, { value: progress }, children),
    );
};
