import type { LbBotGap, LbBotGapTrack, LbBotTrack } from '/@/shared/types/lbbot-types';

import type { ClipState } from '../preview/clip-logic.ts';
import type { ClipTrack } from '../preview/use-clip-player.ts';

import { clipIdentity } from '../preview/clip-logic.ts';
import { gapTracksToFetch } from './gap-stage.ts';

/**
 * Gaps and clips (Task D1): the owned album page's gaps box plays a 30-second clip of each missing
 * track, on the clip player stage B built for the not-owned page (`ClipPlayerProvider`). Pure, so the
 * decisions are tested without React (`gap-clips.harness.ts`).
 *
 * A clip player's row is an index into its track list, and a new list stops whatever plays (its rows
 * mean other tracks). The gaps box's missing list changes under a playing clip: a poll every few
 * seconds while a fill runs, a track landing, the release's lengths arriving. So the box hands the
 * player a list whose rows keep their meaning for the box's life (`gapClipList`): the same object
 * while nothing changes, a landed track's row emptied in place (null; the player answers "no clip"
 * for it and Play clips walks past it), a track that turns up missing later appended at the end.
 */

export interface GapClipList {
    /** One per row the list has ever had (`gapClipKey`), in row order. */
    keys: readonly string[];
    /** The clip player's tracks, row for row; null for a row whose track has left the missing list. */
    tracks: readonly (ClipTrack | null)[];
}

/** What the box reads of the gap record: its missing list, its album and its artist. */
type GapForClips = Partial<Pick<LbBotGap, 'canonicalMbid' | 'rgid'>> &
    Pick<LbBotGap, 'album' | 'artist' | 'stalledPlacement' | 'status' | 'tracks'>;

export const GAP_CLIPS_EMPTY: GapClipList = { keys: [], tracks: [] };

/** A missing row's identity: its place and its title (another edition's track 3 is another row). */
export const gapClipKey = (track: Pick<LbBotGapTrack, 'disc' | 'position' | 'title'>): string =>
    `${track.disc}-${track.position}-${track.title}`;

const titleKey = (title: string): string => title.normalize('NFKC').toLowerCase().trim();

/** MusicBrainz seconds as the find's milliseconds; 0 when not known. */
const msOf = (row: LbBotTrack | undefined): number => {
    const seconds = row?.durationSeconds;
    return typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0
        ? Math.round(seconds * 1000)
        : 0;
};

/**
 * The box's missing rows (`gapTracksToFetch`, the rows it draws) as clip tracks, in that order. The
 * album and the artist are the gap record's; the length is the release tracklist's row at the same
 * disc and position (both known: a position restarts on every disc), else the row with the same
 * title, else 0 (lb-bot then judges the clip without a length).
 */
export const gapClipTracks = (
    gap: GapForClips,
    tracklist: null | readonly LbBotTrack[] | undefined,
): ClipTrack[] => {
    const rows = tracklist ?? [];
    return gapTracksToFetch(gap).map((track) => {
        const byPlace =
            track.disc > 0
                ? rows.find((r) => r.disc === track.disc && r.position === track.position)
                : undefined;
        const key = titleKey(track.title);
        const row = byPlace ?? (key ? rows.find((r) => titleKey(r.title) === key) : undefined);
        return {
            album: gap.album,
            artist: gap.artist,
            durationMs: msOf(row),
            // Clips by identity: the gap answer's release group and canonical release, the slot's own
            // recording id, disc and position ('' / 0 from an older lb-bot: then none is sent).
            ...clipIdentity({
                disc: track.disc,
                position: track.position,
                recording: track.recordingMbid,
                release: gap.canonicalMbid,
                rgid: gap.rgid,
            }),
            title: track.title,
        };
    });
};

const sameTrack = (a: ClipTrack | null, b: ClipTrack | null): boolean =>
    a === b ||
    (!!a &&
        !!b &&
        a.album === b.album &&
        a.artist === b.artist &&
        a.durationMs === b.durationMs &&
        a.title === b.title &&
        // The identity arriving (or changing) replaces the track in place; it never joins a row's key.
        a.rgid === b.rgid &&
        a.release === b.release &&
        a.recording === b.recording &&
        a.disc === b.disc &&
        a.position === b.position);

/**
 * The list the clip player holds, after a read of the gap (`gap` null: no record, the list kept).
 * Rows are never removed or reordered; the same object comes back when nothing in it changed.
 */
export const gapClipList = (
    before: GapClipList,
    gap: GapForClips | null,
    tracklist: null | readonly LbBotTrack[] | undefined,
): GapClipList => {
    if (!gap) return before;
    const missing = gapTracksToFetch(gap);
    const tracks = gapClipTracks(gap, tracklist);
    const now = new Map(missing.map((track, i) => [gapClipKey(track), tracks[i]]));
    const known = new Set(before.keys);
    const keys = [...before.keys, ...[...now.keys()].filter((key) => !known.has(key))];
    const next = keys.map((key) => now.get(key) ?? null);
    const unchanged =
        keys.length === before.keys.length &&
        next.every((track, i) => sameTrack(track, before.tracks[i] ?? null));
    return unchanged ? before : { keys, tracks: next };
};

/** A loading or playing clip whose row's track has left the missing list: stop it. */
export const gapClipStops = (
    state: Pick<ClipState, 'phase' | 'row'>,
    tracks: readonly (ClipTrack | null)[],
): boolean =>
    (state.phase === 'loading' || state.phase === 'playing') &&
    state.row !== null &&
    !tracks[state.row];

/**
 * Fix round 1 (review finding 3): a row's clip is offered once the release's tracklist read has
 * settled, so the find carries the track's length and lb-bot can turn down a live or edited version
 * (a wrong clip is worse than none). A read that failed lets the clip go without a length; a gap
 * with no release has nothing to wait for. `read` is the query's status.
 */
export const gapClipsReady = (mbid: string, read: 'error' | 'pending' | 'success'): boolean =>
    !mbid || read !== 'pending';
