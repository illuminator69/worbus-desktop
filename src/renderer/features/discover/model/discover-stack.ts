import type {
    LbBotBrowseAlbum,
    LbBotFreshRelease,
    LbBotPlaylistMissingAlbum,
    LbBotSimilarArtist,
} from '/@/shared/types/lbbot-types';

/**
 * Discover's stack of music the library does not hold, each with the reason it is there. Ported from
 * Worbus for Android's `discoverStack` (`DiscoverStack.kt`), with a fifth source (the weekly playlists, desktop
 * only until Worbus for Android has it). Pure: the page hands in what each source answered.
 *
 * Dealt round-robin over [fresh, similar, chart, picks, weekly], each source capped, an empty source
 * leaving no hole, a repeated key skipped. Similar artists need their seed: without one there is no
 * honest reason line, so the rows are dropped rather than worded generically.
 *
 * Recorded divergence from Worbus for Android: a browse entry is keyed by rgid, else title and artist, because
 * desktop's `LbBotBrowseAlbum` has no `deezerId`.
 */

export interface StackEntry {
    /** `get` opens the acquire flow (albums); `open` opens the page (artists, which have no Get). */
    action: 'get' | 'open';
    /** A cover URL as the source gave it, or null. */
    art: null | string;
    isArtist: boolean;
    key: string;
    reason: StackReason;
    subtitle: string;
    target: StackTarget;
    title: string;
}

export type StackReason =
    | { artist: string; kind: 'fresh' }
    | { genre: string; kind: 'chart'; rank: number }
    | { kind: 'picked' }
    | { kind: 'similar'; seed: string }
    | { kind: 'weekly' };

export interface StackSources {
    chart: LbBotBrowseAlbum[];
    /** The Deezer genre's name, '' for "All". */
    chartGenreName: string;
    fresh: LbBotFreshRelease[];
    picks: LbBotBrowseAlbum[];
    similar: LbBotSimilarArtist[];
    similarSeed: string;
    weekly: LbBotPlaylistMissingAlbum[];
}

export type StackTarget =
    | { album: LbBotBrowseAlbum; kind: 'browse' }
    | { artist: LbBotSimilarArtist; kind: 'artist' }
    | { kind: 'release'; release: LbBotFreshRelease }
    | { kind: 'weekly'; weekly: LbBotPlaylistMissingAlbum };

const CAPS = { chart: 2, fresh: 3, picks: 2, similar: 3, weekly: 2 } as const;

const browseKey = (a: LbBotBrowseAlbum) => a.rgid || `${a.title}\u0000${a.artist}`;

const distinct = <T>(rows: T[], key: (row: T) => string): T[] => {
    const seen = new Set<string>();
    return rows.filter((row) => {
        const k = key(row);
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
    });
};

export const discoverStack = (src: StackSources, limit = 20): StackEntry[] => {
    const fresh: StackEntry[] = distinct(
        src.fresh.filter((r) => r.artistOwned && !r.releaseOwned && r.releaseGroupMbid),
        (r) => r.releaseGroupMbid,
    )
        .slice(0, CAPS.fresh)
        .map((release) => ({
            action: 'get',
            art: release.coverUrl || null,
            isArtist: false,
            key: `fresh:${release.releaseGroupMbid}`,
            reason: { artist: release.artist, kind: 'fresh' },
            subtitle: release.artist,
            target: { kind: 'release', release },
            title: release.releaseName,
        }));

    const similar: StackEntry[] = src.similarSeed.trim()
        ? distinct(
              src.similar.filter((a) => !a.owned && !a.artistId && a.mbid),
              (a) => a.mbid,
          )
              .slice(0, CAPS.similar)
              .map((artist) => ({
                  action: 'open',
                  art: null,
                  isArtist: true,
                  key: `similar:${artist.mbid}`,
                  reason: { kind: 'similar', seed: src.similarSeed },
                  subtitle: '',
                  target: { artist, kind: 'artist' },
                  title: artist.name,
              }))
        : [];

    const browse = (
        albums: LbBotBrowseAlbum[],
        prefix: string,
        cap: number,
        reason: (rank: number) => StackReason,
    ): StackEntry[] =>
        // The rank is the album's place in the whole feed, so it is taken before the filters.
        distinct(
            albums
                .map((album, i) => ({ album, rank: i + 1 }))
                .filter(({ album }) => !album.releaseOwned && album.title.trim()),
            ({ album }) => browseKey(album),
        )
            .slice(0, cap)
            .map(({ album, rank }) => ({
                action: 'get',
                art: album.coverUrl || null,
                isArtist: false,
                key: `${prefix}:${browseKey(album)}`,
                reason: reason(rank),
                subtitle: album.artist,
                target: { album, kind: 'browse' },
                title: album.title,
            }));

    const chart = browse(src.chart, 'chart', CAPS.chart, (rank) => ({
        genre: src.chartGenreName,
        kind: 'chart',
        rank,
    }));
    const picks = browse(src.picks, 'picked', CAPS.picks, () => ({ kind: 'picked' }));

    const weekly: StackEntry[] = distinct(
        src.weekly.filter((w) => w.missingCount > 0),
        (w) => w.rgid || w.groupId,
    )
        .slice(0, CAPS.weekly)
        .map((w) => ({
            action: 'get',
            art: w.coverUrl || null,
            isArtist: false,
            key: `weekly:${w.rgid || w.groupId}`,
            reason: { kind: 'weekly' },
            subtitle: w.artist,
            target: { kind: 'weekly', weekly: w },
            title: w.album,
        }));

    const sources = [fresh, similar, chart, picks, weekly];
    const out: StackEntry[] = [];
    for (let round = 0; out.length < limit && sources.some((s) => round < s.length); round++) {
        for (const source of sources) {
            if (out.length >= limit) break;
            const entry = source[round];
            if (entry && !out.some((e) => e.key === entry.key)) out.push(entry);
        }
    }
    return out;
};

/** The line under a card: why it is here. Plain words, one middle dot. */
export const reasonLine = (reason: StackReason): string => {
    switch (reason.kind) {
        case 'chart':
            return reason.genre
                ? `On the chart · ${reason.genre} #${reason.rank}`
                : `On the chart · #${reason.rank}`;
        case 'fresh':
            return `New from ${reason.artist}`;
        case 'picked':
            return "Picked by Deezer's editors";
        case 'similar':
            return `Similar to ${reason.seed}`;
        case 'weekly':
            return 'In your weekly playlist';
    }
};
