import type { LbBotTrack } from '/@/shared/types/lbbot-types';

import type { ClipTrack } from '../preview/use-clip-player.ts';

import { clipIdentity, durationMsOf } from '../preview/clip-logic.ts';

/**
 * Clips by identity: the not-owned album page's tracks for the clip player, pure so the harness can
 * test them (`album-clips.harness.ts`). A clip find carries the page's release group (`rgid`), the
 * release whose tracklist the page shows (`release`: the picked edition's own, not the first variant's)
 * and each row's recording id, disc and position, so lb-bot can find the clip by identity.
 */
export const albumClipTracks = (
    page: { album: string; artist: string; release: string; rgid: string },
    tracklist: null | readonly LbBotTrack[] | undefined,
): ClipTrack[] =>
    (tracklist ?? []).map((track) => ({
        album: page.album,
        artist: page.artist,
        durationMs: durationMsOf(track),
        ...clipIdentity({
            disc: track.disc,
            position: track.position,
            recording: track.recordingMbid,
            release: page.release,
            rgid: page.rgid,
        }),
        title: track.title,
    }));

/**
 * The page's clip list is named by its album and its release: the same rows arriving again with their
 * ids filled in a moment later are the same list (a playing clip goes on), and another edition's rows,
 * or another album's, are another (the player resets, `ClipPlayerProvider`'s `listKey`).
 */
export const albumClipListKey = (rgid: string, release: string): string => `${rgid}|${release}`;
