import type {
    LbBotListenBrainzChart,
    LbBotListenBrainzChartAlbum,
    LbBotPlaylistMissingAlbum,
    LbBotPlaylistsMissing,
} from '/@/shared/types/lbbot-types';

/**
 * Discovery stage 2: what the two ListenBrainz Discover rows show, `lb-charts` and
 * `weekly-missing`. Pure (type imports only), so `listenbrainz-rows.harness.ts` runs it. A row with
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
