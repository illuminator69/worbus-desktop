import type { LbBotFreshFeed, LbBotFreshRelease } from '/@/shared/types/lbbot-types';

/**
 * `GET /lb/fresh-releases` as the renderer gets it: an allow-list of the contract's keys, one row
 * at a time. Pure (type imports only), so `fresh-releases-body.harness.ts` runs it.
 *
 * `hasCover` rides along only when lb-bot sends a boolean: absent is "lb-bot did not say" (an
 * older lb-bot) and the renderer keeps today's behaviour for it, so it must never become false.
 */

type Json = Record<string, unknown>;

const str = (value: unknown): string => (typeof value === 'string' ? value : '');
const num = (value: unknown): number => {
    const n = typeof value === 'string' ? Number(value) : (value as number);
    return Number.isFinite(n) ? n : 0;
};
const strList = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && !!v) : [];

const toFreshRelease = (row: unknown): LbBotFreshRelease[] => {
    if (!row || typeof row !== 'object') return [];
    const r = row as Json;
    return [
        {
            artist: str(r.artist),
            artistId: str(r.artistId),
            artistMbids: strList(r.artistMbids),
            artistOwned: r.artistOwned === true,
            // I-006 rider: absent from an older lb-bot, and absent is not 0.
            ...(typeof r.artistPlays === 'number' ? { artistPlays: r.artistPlays } : {}),
            coverUrl: str(r.coverUrl),
            // Cover fix: absent is unknown, not false.
            ...(typeof r.hasCover === 'boolean' ? { hasCover: r.hasCover } : {}),
            releaseAlbumId: str(r.releaseAlbumId),
            releaseDate: str(r.releaseDate),
            releaseGroupMbid: str(r.releaseGroupMbid),
            releaseMbid: str(r.releaseMbid),
            releaseName: str(r.releaseName),
            releaseOwned: r.releaseOwned === true,
            secondaryType: str(r.secondaryType),
            type: str(r.type),
        },
    ];
};

export const toFreshFeed = (data: Json | null): LbBotFreshFeed | null => {
    if (!data || !Array.isArray(data.releases)) return null;
    const releases = data.releases.flatMap(toFreshRelease);
    // `total` is what lb-bot had before its own cut, so the page can say
    // "showing N of M" rather than implying the feed is this small.
    return {
        releases,
        total: num(data.total) || releases.length,
        truncated: data.truncated === true,
    };
};
