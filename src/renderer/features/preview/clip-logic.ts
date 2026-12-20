import type { LbBotClip, LbBotClipAudio, LbBotResult } from '/@/shared/types/lbbot-types';

/**
 * Clips, stage B (design §4): what one tap's answers mean, and when a row's control is a clip. Pure, so
 * the decisions are tested without Electron (`clip-logic.harness.ts`).
 *
 * Stage A's contract: the find answers `{found, id, ...}` or `{found: false}`, 400 for a missing
 * artist or title, 502 when Deezer did not answer; the audio answers the bytes, 404 "no clip" or 502.
 * A 404 on the find comes from an lb-bot without the route, and means no clips on this server for the
 * rest of the session.
 */

/** What a row says after a tap. `failed` is a clip that arrived but cannot be played. */
export type ClipOutcome = 'couldNotCheck' | 'failed' | 'noClipsHere' | 'none' | 'play';

/** The find's answer alone: `fetch` when it found a clip and its audio is the next ask. */
export const findOutcome = (
    find: LbBotResult<LbBotClip>,
): 'fetch' | Exclude<ClipOutcome, 'play'> => {
    if (!find.ok) {
        if (find.status === 404) return 'noClipsHere';
        // A find without artist or title: lb-bot will never find one, asking again does not help.
        if (find.status === 400) return 'none';
        return 'couldNotCheck';
    }
    return find.data?.found && find.data.id ? 'fetch' : 'none';
};

/** Both answers. `audio` is null when it was not asked for. */
export const clipOutcome = (
    find: LbBotResult<LbBotClip>,
    audio: LbBotClipAudio | null,
): ClipOutcome => {
    const first = findOutcome(find);
    if (first !== 'fetch') return first;
    if (!audio) return 'couldNotCheck';
    if (!audio.ok) {
        if (audio.truncated || audio.tooLarge) return 'failed';
        if (audio.status === 400 || audio.status === 404) return 'none';
        return 'couldNotCheck';
    }
    return audio.bytes && audio.bytes.length > 0 ? 'play' : 'failed';
};

/**
 * Whether a row's control is a clip: never when the full-length preview is there (it wins), only when
 * the hub announces both clip routes, and not after a find answered 404 in this session.
 */
export const clipOffered = (input: {
    audioRoute: boolean;
    findRoute: boolean;
    fullPreview: boolean;
    noClipsHere: boolean;
}): boolean => !input.fullPreview && input.findRoute && input.audioRoute && !input.noClipsHere;

/** The track's MusicBrainz length as the find's `durationMs`; undefined when it has none. */
export const durationMsOf = (track: { durationSeconds?: number }): number | undefined => {
    const seconds = track.durationSeconds;
    return typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0
        ? Math.round(seconds * 1000)
        : undefined;
};

/**
 * Clips by identity: what a find sends of the album's and the track's MusicBrainz identity. Every field
 * is optional and an unknown one is absent, never '' or 0 (the main process sends a param only when
 * it has a value, and lb-bot ignores a malformed one). The disc and the position are lb-bot's
 * tiebreak between two tracks of one album, so they go only along with an id; alone they would make
 * an older lb-bot's find differ from the one it always got.
 */
export interface ClipIdentity {
    disc?: number;
    position?: number;
    /** The track's recording MBID. */
    recording?: string;
    /** The release whose tracklist the page shows. */
    release?: string;
    /** The release group. */
    rgid?: string;
}

const positive = (value: number | undefined): value is number =>
    typeof value === 'number' && Number.isInteger(value) && value > 0;

export const clipIdentity = (input: ClipIdentity): ClipIdentity => {
    const hasId = !!(input.rgid || input.release || input.recording);
    return {
        ...(input.rgid ? { rgid: input.rgid } : {}),
        ...(input.release ? { release: input.release } : {}),
        ...(input.recording ? { recording: input.recording } : {}),
        ...(hasId && positive(input.disc) ? { disc: input.disc } : {}),
        ...(hasId && positive(input.position) ? { position: input.position } : {}),
    };
};

/**
 * Ruling 8: a clip whose decoded length is under 80 % of the find's `seconds` (lb-bot says 30) arrived
 * in part - a truncated MP3 plays its first second and ends cleanly. Checked on every clip: the hub's
 * Content-Length is that of the body it buffered, so it cannot show a cut before the hub. An unknown
 * length (NaN, Infinity) or a find without `seconds` is not judged.
 */
export const clipTooShort = (loadedSeconds: number, findSeconds: number): boolean =>
    findSeconds > 0 && Number.isFinite(loadedSeconds) && loadedSeconds < 0.8 * findSeconds;

// ---------------------------------------------------------------------------
// One clip on a row (Task D2): the page's clip state and the main player's hand-off
// ---------------------------------------------------------------------------

/**
 * What happens to the page's clip player:
 * - `tap`: a row's control; `mainPlaying` is "this device is the active one and its player plays".
 * - `playAll`: the header's Play clips over rows 0 to `count - 1` (or, while it runs, its Stop clips).
 * - `answer`: the find and the audio answered; anything but `play` ends that row's clip with it.
 * - `progress`, `started`, `ended`: the clip element's own.
 * - `decodeFailed`: the element would not decode (its `error`, a rejected play(), a clip too short).
 * - `mainStarted`: the main player went PLAYING for a reason that is not the clip's (a media key, MPRIS,
 *   the player bar, a transfer here), or another device took the session: stop, resume nothing.
 * - `stop`: the user's stop, or leaving the page or the window.
 * - `reset`: the track list changed (another edition, another album on the same route): stop as
 *   `stop` does, and clear any row's outcome, since row n is now another track (review Q2).
 */
export type ClipEvent =
    | { count: number; mainPlaying: boolean; type: 'playAll' }
    | { mainPlaying: boolean; row: number; type: 'tap' }
    | { mainPlaying: boolean; token: number; type: 'willPlay' }
    | { outcome: ClipOutcome; token: number; type: 'answer' }
    | { progress: number; token: number; type: 'progress' }
    | { token: number; type: 'decodeFailed' }
    | { token: number; type: 'ended' }
    | { token: number; type: 'started' }
    | { type: 'mainStarted' }
    | { type: 'reset' }
    | { type: 'stop' };

export type ClipPhase = 'couldNotCheck' | 'failed' | 'idle' | 'loading' | 'none' | 'playing';

export interface ClipState {
    /** The clip controller paused the main player and owes it a resume. Only while a clip is loading
     *  or playing: a second clip takes the first one's pause over (Ruling 6). */
    pausedMain: boolean;
    /** B-524: the main player was playing at the tap, and the clip pauses it only once a clip WILL
     *  play (`willPlay`: found, and its bytes are here). Until then nothing is paused, so a row with
     *  no clip, or a check that failed, sends no pause and no play. */
    pauseOnPlay: boolean;
    phase: ClipPhase;
    /** 0 to 1, the clip element's position; 0 until it plays. */
    progress: number;
    /** The row (its index in the track list) the phase is about; null when idle. */
    row: null | number;
    /** Per tap: an answer carrying an older token is dropped when it lands (review focus 1). */
    token: number;
    /** Play clips is running over rows 0 to `count - 1`; null for a single row's clip. */
    walk: null | { count: number };
}

export interface ClipStep {
    /** Fetch and play this row's clip under this token. */
    load: null | { row: number; token: number };
    /** Pause the main player (through the local store only). */
    pauseMain: boolean;
    /** Resume the main player: the clip paused it and is done with it. */
    resumeMain: boolean;
    state: ClipState;
    /** Stop and drop the clip element that is there now. */
    stopAudio: boolean;
}

export const CLIP_IDLE: ClipState = {
    pausedMain: false,
    pauseOnPlay: false,
    phase: 'idle',
    progress: 0,
    row: null,
    token: 0,
    walk: null,
};

const isActive = (state: ClipState) => state.phase === 'loading' || state.phase === 'playing';

const step = (state: ClipState, effects: Partial<Omit<ClipStep, 'state'>> = {}): ClipStep => ({
    load: null,
    pauseMain: false,
    resumeMain: false,
    stopAudio: false,
    ...effects,
    state,
});

/** The clip is over: the row shows `phase` (idle clears it), and the main player comes back if the
 *  clip paused it and `resume` holds. */
const finish = (state: ClipState, phase: ClipPhase, resume: boolean, stopAudio = true): ClipStep =>
    step(
        {
            ...state,
            pausedMain: false,
            pauseOnPlay: false,
            phase,
            progress: 0,
            row: phase === 'idle' ? null : state.row,
            walk: null,
        },
        { resumeMain: resume && state.pausedMain, stopAudio },
    );

/** Load `row` under a new token, keeping (or taking) the main player's pause: one pause and one
 *  resume for a whole run of clips (Ruling 6). */
const begin = (
    state: ClipState,
    row: number,
    mainPlaying: boolean,
    walk: ClipState['walk'],
): ClipStep => {
    const token = state.token + 1;
    const held = isActive(state) && state.pausedMain;
    // B-524: the pause waits for `willPlay`; a run of rows keeps the wish across rows with no clip.
    const pauseOnPlay = !held && (mainPlaying || (isActive(state) && state.pauseOnPlay));
    return step(
        { pausedMain: held, pauseOnPlay, phase: 'loading', progress: 0, row, token, walk },
        { load: { row, token }, stopAudio: isActive(state) },
    );
};

/** This row is done (ended, no clip, would not play): Play clips goes on to the next row, a single
 *  clip ends there. The last row ends the walk and hands the music back. */
const onward = (state: ClipState, phase: ClipPhase): ClipStep => {
    const next = (state.row ?? -1) + 1;
    if (state.walk && next < state.walk.count) return begin(state, next, false, state.walk);
    return finish(state, state.walk ? 'idle' : phase, true);
};

export const nextClipState = (state: ClipState, event: ClipEvent): ClipStep => {
    switch (event.type) {
        case 'answer': {
            if (event.token !== state.token || !isActive(state)) return step(state);
            if (event.outcome === 'play') return step(state);
            // Play clips skips a row with no clip, or one that would not play, and stops on the
            // first "couldn't check", which that row then says (review focus 5).
            if (event.outcome === 'none' || event.outcome === 'failed') {
                return onward(state, event.outcome);
            }
            return finish(state, event.outcome === 'noClipsHere' ? 'idle' : event.outcome, true);
        }
        case 'decodeFailed':
            if (event.token !== state.token || !isActive(state)) return step(state);
            return onward(state, 'failed');
        case 'ended':
            if (event.token !== state.token || !isActive(state)) return step(state);
            return onward(state, 'idle');
        case 'mainStarted':
            if (!isActive(state)) return step(state);
            return finish(state, 'idle', false);
        case 'playAll':
            // While it runs, the same button is Stop clips.
            if (isActive(state) && state.walk) return finish(state, 'idle', true);
            if (event.count <= 0) return step(state);
            return begin(state, 0, event.mainPlaying, { count: event.count });
        case 'progress':
            if (event.token !== state.token || state.phase !== 'playing') return step(state);
            return step({ ...state, progress: Math.min(1, Math.max(0, event.progress)) });
        case 'reset':
            if (isActive(state)) return finish(state, 'idle', true);
            if (state.phase === 'idle' && state.row === null) return step(state);
            return step({ ...state, phase: 'idle', progress: 0, row: null, walk: null });
        case 'started':
            if (event.token !== state.token || state.phase !== 'loading') return step(state);
            return step({ ...state, phase: 'playing', progress: 0 });
        case 'stop':
            if (!isActive(state)) return step(state);
            return finish(state, 'idle', true);
        case 'tap':
            // A tap on the row that is loading or playing is its stop; on any other row it plays that
            // row's clip alone (a running Play clips ends).
            if (isActive(state) && state.row === event.row) return finish(state, 'idle', true);
            return begin(state, event.row, event.mainPlaying, null);
        case 'willPlay': {
            // A clip is found and its bytes are here: pause the main player now (its fade then runs
            // while the clip decodes), if it is still playing and this run has not paused it yet.
            if (event.token !== state.token || !isActive(state)) return step(state);
            if (!state.pauseOnPlay) return step(state);
            if (!event.mainPlaying) return step({ ...state, pauseOnPlay: false });
            return step({ ...state, pausedMain: true, pauseOnPlay: false }, { pauseMain: true });
        }
    }
};

/**
 * Review Q1: whether the clip may give the music back. Only to the player it paused, as it left it:
 * still paused (not stopped by the user, a media key, the queue ending or another device clearing
 * it), on the same queue entry (`_uniqueId`; Next, Previous or a queue edit while paused move it) or
 * the same radio stream (`playingIdentity`), and with no other device holding the session.
 */
export const resumeAllowed = (
    paused: { songId: string | undefined },
    now: { remote: boolean; songId: string | undefined; status: string },
): boolean =>
    !now.remote && now.status === 'paused' && !!paused.songId && now.songId === paused.songId;

/**
 * Review R2: what the main player is playing, for `resumeAllowed`'s snapshot. While internet radio is
 * active that is its stream (radio plays with the queue left alone, often empty), else the queue
 * entry. Undefined when neither is there.
 */
export const playingIdentity = (now: {
    radioStreamUrl: null | string | undefined;
    songId: string | undefined;
}): string | undefined =>
    now.radioStreamUrl
        ? `radio:${now.radioStreamUrl}`
        : now.songId
          ? `queue:${now.songId}`
          : undefined;

/**
 * The owner's answer (ledger Ruling 18): whether a clip pauses the main player. Only this device's own
 * audio (the web or mpv engine, `PlayerType` `web`/`local`), only while it plays, and only with no other
 * device holding the session. DLNA and jukebox playback is left alone: the clip plays here beside it,
 * with no pause, no resume and no hub pause/play pair.
 */
export const clipPausesMain = (now: {
    engine: string;
    playing: boolean;
    remote: boolean;
}): boolean => now.playing && !now.remote && (now.engine === 'web' || now.engine === 'local');

/**
 * The clip's gain (Ruling 7, and the owner's answer in Ruling 18): the store volume as a linear gain,
 * muted exactly when the app is muted, as the main player is.
 */
export const clipGain = (now: {
    muted: boolean;
    volume: number;
}): { muted: boolean; volume: number } => ({
    muted: now.muted,
    volume: Number.isFinite(now.volume) ? Math.min(1, Math.max(0, now.volume / 100)) : 0,
});

/**
 * What a page's clip player resets on (review Q2; gaps and clips fix round 1): a new track list, or,
 * for a page whose list changes while its rows keep their meaning (the gaps box: a landed row emptied
 * in place, the lengths arriving), the list's name, `listKey`, alone.
 */
export const clipListIdentity = <T>(listKey: string | undefined, tracks: T): string | T =>
    listKey ?? tracks;
