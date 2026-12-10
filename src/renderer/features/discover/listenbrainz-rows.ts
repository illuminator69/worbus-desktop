import type {
    LbBotListenBrainzChart,
    LbBotListenBrainzChartAlbum,
    LbBotPlaylistMissingAlbum,
    LbBotPlaylistsMissing,
} from '/@/shared/types/lbbot-types';

/**
 * Discovery stage 2: what the ListenBrainz chart and the weekly row show. Pure (type imports only), so `listenbrainz-rows.harness.ts` runs it. A row with
 * nothing to show renders nothing (`DiscoverRow`'s rule): every "nothing" case below is an empty
 * list.
 */

/** The chart names popularity, not a reason about you, and says so. */
export const LB_CHARTS_BECAUSE = "Popularity among ListenBrainz's listeners, not a recommendation";

/** The weekly row's reason, with the loose tracks (named outside any album) as a count. */
export const weeklyMissingBecause = (looseTracks: number): string => {
    const base = 'Albums your ListenBrainz weekly playlists name that your library lacks';
    if (looseTracks <= 0) return base;
    return `${base}, and ${looseTracks} loose ${looseTracks === 1 ? 'track' : 'tracks'}`;
};

/** The chart's albums: none while ListenBrainz computes the range (`ready: false`). */
export const lbChartAlbums = (
    answer: LbBotListenBrainzChart | null | undefined,
): LbBotListenBrainzChartAlbum[] => (answer?.ready ? answer.albums : []);

/** The weekly row's albums: none before any scan (`scannedAt: null`) or when it found none. */
export const weeklyMissingAlbums = (
    answer: LbBotPlaylistsMissing | null | undefined,
): LbBotPlaylistMissingAlbum[] => (answer && answer.scannedAt !== null ? answer.albums : []);

/**
 * Where a chart tile goes, by id only: the library's album when the row names one, else the album
 * page by release group (an owned row may come without an album id; that page then finds the
 * library's album itself).
 */
export const chartTileTarget = (
    album: LbBotListenBrainzChartAlbum,
):
    | { albumId: string; kind: 'library' }
    | { artist: string; kind: 'external'; rgid: string; title: string } =>
    album.releaseOwned && album.releaseAlbumId
        ? { albumId: album.releaseAlbumId, kind: 'library' }
        : { artist: album.artist, kind: 'external', rgid: album.rgid, title: album.title };

/**
 * B-503: an answer from before any playlist scan (`scannedAt: null`). It is not kept fresh, so the
 * first mount or event after the scan reads the row again. No answer at all is
 * `staleUnlessAnswered`'s case.
 */
export const weeklyMissingPreScan = (answer: LbBotPlaylistsMissing | null | undefined): boolean =>
    !!answer && answer.scannedAt === null;

export type WeeklyRowItem<P extends { id: string }> =
    | {
          action: 'get';
          album: LbBotPlaylistMissingAlbum;
          badge: 'notInLibrary';
          key: string;
          kind: 'album';
      }
    | { action: 'open'; badge: null; key: string; kind: 'playlist'; playlist: P };

/**
 * The "Your weekly playlists and the albums from them" row: the ListenBrainz playlists first, then
 * the albums those playlists name that the library lacks (each "Not in library", with Get). Each
 * once. Nothing when both are empty, which the row renders as nothing.
 */
export const weeklyRowItems = <P extends { id: string }>(
    playlists: P[],
    albums: LbBotPlaylistMissingAlbum[],
): WeeklyRowItem<P>[] => {
    const seen = new Set<string>();
    const out: WeeklyRowItem<P>[] = [];
    for (const playlist of playlists) {
        const key = `playlist:${playlist.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ action: 'open', badge: null, key, kind: 'playlist', playlist });
    }
    for (const album of albums) {
        if (album.missingCount <= 0) continue;
        const key = `album:${album.rgid || album.groupId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ action: 'get', album, badge: 'notInLibrary', key, kind: 'album' });
    }
    return out;
};
