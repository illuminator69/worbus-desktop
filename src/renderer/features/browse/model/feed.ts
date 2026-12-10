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
