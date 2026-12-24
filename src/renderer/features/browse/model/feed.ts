/**
 * The tiles of a Charts or Editors' picks page. Pure: the page hands in what lb-bot answered.
 *
 * Only a chart is ranked: an editor's selection has no order worth showing. A row is one album once,
 * by release-group id, else by title and artist. A page shows at most 50.
 */

export const FEED_CAP = 50;

export interface FeedAlbum {
    artist: string;
    coverUrl: string;
    releaseAlbumId: string;
    releaseOwned: boolean;
    rgid: string;
    title: string;
}

export type FeedKind = 'chart' | 'editorial';

export interface FeedTile<T extends FeedAlbum = FeedAlbum> {
    album: T;
    badge: 'inLibrary' | 'notInLibrary';
    key: string;
    rank: null | number;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

const identity = (a: FeedAlbum) =>
    a.rgid ? `rg:${a.rgid}` : `n:${norm(a.title)}|${norm(a.artist)}`;

const build = <T extends FeedAlbum>(albums: T[], ranked: boolean): FeedTile<T>[] => {
    const seen = new Set<string>();
    const out: FeedTile<T>[] = [];
    for (const album of albums) {
        const key = identity(album);
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({
            album,
            badge: album.releaseOwned ? 'inLibrary' : 'notInLibrary',
            key,
            rank: ranked ? out.length + 1 : null,
        });
        if (out.length >= FEED_CAP) break;
    }
    return out;
};

export const feedTiles = <T extends FeedAlbum>(albums: T[], kind: FeedKind): FeedTile<T>[] =>
    build(albums, kind === 'chart');

/** ListenBrainz's chart: albums only, ranked by the order lb-bot sent (most played first). */
export const lbChartTiles = <T extends FeedAlbum>(chart: { albums: T[] }): FeedTile<T>[] =>
    build(chart.albums, true);

export type FeedState = 'away' | 'empty' | 'failed' | 'loading' | 'tiles';

/**
 * What a Charts or Editors' picks page draws. lb-bot's readers are fail-soft and answer `null` when
 * the hub or lb-bot did not, so `null` (or a thrown query) is a failure to retry, and only an
 * answered feed with no albums is empty. While the server is away there is no asking again: what it
 * answered for this very list stands, else the page says why it has none.
 */
export const feedState = (q: {
    /** The library tools cannot be reached. */
    away: boolean;
    /** ...because the app is still connecting to the server. */
    connecting?: boolean;
    data: null | undefined | { albums: unknown[] };
    isError: boolean;
    isLoading: boolean;
    isPlaceholderData: boolean;
    /** Retry was pressed and its answer is not in yet. */
    retrying?: boolean;
    tiles: number;
}): FeedState => {
    if (q.away && (!q.data || q.isPlaceholderData)) return q.connecting ? 'loading' : 'away';
    if (q.isLoading || q.retrying) return 'loading';
    if (!q.data || q.isError) return 'failed';
    if (q.tiles === 0 && !q.isPlaceholderData) return 'empty';
    return 'tiles';
};
