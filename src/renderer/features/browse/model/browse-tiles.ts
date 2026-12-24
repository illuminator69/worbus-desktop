/**
 * Which of Browse's five pages are on offer, and the order they are drawn in. Worbus for Android's `browseTiles` rule:
 * Genres always (it is Navidrome's own list); Charts when Deezer's chart or ListenBrainz's chart is
 * served; Editors' picks when Deezer's editorial route is; Fresh and Discover when lb-bot answers. A page
 * that cannot be answered has no tile and no preview row, and the others close up around it.
 */

export interface BrowseCaps {
    chart: boolean;
    lbBot: boolean;
    lbChart: boolean;
    picks: boolean;
}

export type Tile = 'charts' | 'discover' | 'fresh' | 'genres' | 'picks';

export const browseTiles = (caps: BrowseCaps): Tile[] => {
    const tiles: Tile[] = ['genres'];
    if (caps.chart || caps.lbChart) tiles.push('charts');
    if (caps.picks) tiles.push('picks');
    if (caps.lbBot) tiles.push('fresh', 'discover');
    return tiles;
};

/**
 * Whether the sidebar has a Browse row: Browse offers more than the genres, which Library has too.
 * While a server that is set up has not answered (the app starting, a dropped connection) the last
 * answer stands, so the rows under it do not move each time.
 */
export const browseRowShown = (row: {
    answered: boolean;
    offered: boolean;
    remembered: boolean;
    setUp: boolean;
}): boolean => (row.answered ? row.offered : row.setUp && row.remembered);

const PREVIEW: Tile[] = ['discover', 'fresh', 'charts', 'picks', 'genres'];

/** The preview rows under the tiles: Discover first (owner, 2026-12-10), only for the tiles present. */
export const previewOrder = (tiles: Tile[]): Tile[] => PREVIEW.filter((t) => tiles.includes(t));

/** Where each tile leads. String literals: this module runs under `node --test`, which cannot import the AppRoute enum. */
export const TILE_PATH: Record<Tile, string> = {
    charts: '/browse/charts',
    discover: '/explore',
    fresh: '/fresh',
    genres: '/browse/genres',
    picks: '/browse/picks',
};

/** Two hues per tile (gradient start and end): five separated families, fixed rather than hashed from the name. */
export const TILE_HUE: Record<Tile, [number, number]> = {
    charts: [18, 38],
    discover: [330, 350],
    fresh: [200, 220],
    genres: [265, 285],
    picks: [150, 170],
};

/** The tile a Browse address belongs to; the hub (and anything else) is null. */
export const tileForPath = (pathname: string): null | Tile => {
    if (pathname === '/browse/charts') return 'charts';
    if (pathname === '/browse/picks') return 'picks';
    if (pathname === '/browse/genres') return 'genres';
    if (pathname === '/fresh' || pathname.startsWith('/fresh/')) return 'fresh';
    if (pathname === '/explore') return 'discover';
    return null;
};

/** Past this scroll offset the tile row folds to its notch; back under `NOTCH_OUT` it opens again. */
export const NOTCH_IN = 48;
export const NOTCH_OUT = 8;
/** The least a page must be able to scroll before the row may fold: folding hands the page up to 80 px. */
export const NOTCH_ROOM = 200;

/**
 * Whether the tile row is the notch after a scroll of the page. `room` is how far the page can scroll
 * (0 for a carousel scrolling sideways: ignored). The two thresholds and the room rule keep it from
 * flapping: folding makes the page taller, which must never scroll it back over the way out.
 */
export const notchAfterScroll = (
    notch: boolean,
    scroll: { room: number; scrollTop: number },
): boolean => {
    if (scroll.room <= 0) return notch;
    if (notch) return scroll.scrollTop > NOTCH_OUT;
    return scroll.scrollTop > NOTCH_IN && scroll.room >= NOTCH_ROOM;
};
