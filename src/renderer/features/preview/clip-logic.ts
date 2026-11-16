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
