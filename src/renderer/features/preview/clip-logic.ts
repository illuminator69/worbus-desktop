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
 * Ruling 8: with no Content-Length to check the bytes against, a clip whose decoded length is under 80 %
 * of the find's `seconds` arrived in part (a truncated MP3 plays its first second and ends cleanly).
 * An unknown length (NaN, Infinity) or a find without `seconds` is not judged.
 */
export const clipTooShort = (loadedSeconds: number, findSeconds: number): boolean =>
    findSeconds > 0 && Number.isFinite(loadedSeconds) && loadedSeconds < 0.8 * findSeconds;

// ---------------------------------------------------------------------------
// One clip on a row (Task D2): the page's clip state and the main player's hand-off
// ---------------------------------------------------------------------------

export type ClipEvent =
    /** The find and the audio answered: anything but `play` ends the clip with that outcome. */
    | {
          mainPlaying: boolean;
          row: number;
          /** This device is the active one and its player is playing. */ type: 'tap';
      }
    /** The element would not decode (its `error`, a rejected play(), a clip too short). */
    | { outcome: ClipOutcome; token: number; type: 'answer' }
    /** The main player went PLAYING for a reason that is not the clip's (a media key, MPRIS, the
     *  player bar, a transfer here), or another device took the session: stop, resume nothing. */
    | { progress: number; token: number; type: 'progress' }
    | { token: number; type: 'decodeFailed' }
    | { token: number; type: 'ended' }
    | { token: number; type: 'started' }
    | { type: 'mainStarted' }
    /** The user's stop, or leaving the page or the window. */
    | { type: 'stop' };

export type ClipPhase = 'couldNotCheck' | 'failed' | 'idle' | 'loading' | 'none' | 'playing';

export interface ClipState {
    /** The clip controller paused the main player and owes it a resume. Only while a clip is loading
     *  or playing: a second clip takes the first one's pause over (Ruling 6). */
    pausedMain: boolean;
    phase: ClipPhase;
    /** 0 to 1, the clip element's position; 0 until it plays. */
    progress: number;
    /** The row (its index in the track list) the phase is about; null when idle. */
    row: null | number;
    /** Per tap: an answer carrying an older token is dropped when it lands (review focus 1). */
    token: number;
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
    phase: 'idle',
    progress: 0,
    row: null,
    token: 0,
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
            phase,
            progress: 0,
            row: phase === 'idle' ? null : state.row,
        },
        { resumeMain: resume && state.pausedMain, stopAudio },
    );

export const nextClipState = (state: ClipState, event: ClipEvent): ClipStep => {
    switch (event.type) {
        case 'answer': {
            if (event.token !== state.token || !isActive(state)) return step(state);
            if (event.outcome === 'play') return step(state);
            return finish(state, event.outcome === 'noClipsHere' ? 'idle' : event.outcome, true);
        }
        case 'decodeFailed':
            if (event.token !== state.token || !isActive(state)) return step(state);
            return finish(state, 'failed', true);
        case 'ended':
            if (event.token !== state.token || !isActive(state)) return step(state);
            return finish(state, 'idle', true);
        case 'mainStarted':
            if (!isActive(state)) return step(state);
            return finish(state, 'idle', false);
        case 'progress':
            if (event.token !== state.token || state.phase !== 'playing') return step(state);
            return step({ ...state, progress: Math.min(1, Math.max(0, event.progress)) });
        case 'started':
            if (event.token !== state.token || state.phase !== 'loading') return step(state);
            return step({ ...state, phase: 'playing', progress: 0 });
        case 'stop':
            if (!isActive(state)) return step(state);
            return finish(state, 'idle', true);
        case 'tap': {
            // A tap on the row that is loading or playing is its stop.
            if (isActive(state) && state.row === event.row) return finish(state, 'idle', true);
            const pauseMain = event.mainPlaying && !state.pausedMain;
            const token = state.token + 1;
            return step(
                {
                    pausedMain: (isActive(state) && state.pausedMain) || event.mainPlaying,
                    phase: 'loading',
                    progress: 0,
                    row: event.row,
                    token,
                },
                { load: { row: event.row, token }, pauseMain, stopAudio: isActive(state) },
            );
        }
    }
};
