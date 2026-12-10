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

const PREVIEW: Tile[] = ['discover', 'fresh', 'charts', 'picks', 'genres'];

/** The preview rows under the tiles: Discover first (owner, 2026-12-10), only for the tiles present. */
export const previewOrder = (tiles: Tile[]): Tile[] => PREVIEW.filter((t) => tiles.includes(t));
