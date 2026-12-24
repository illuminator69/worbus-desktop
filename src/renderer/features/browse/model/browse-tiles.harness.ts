import assert from 'node:assert/strict';
import test from 'node:test';

import {
    browseRowShown,
    browseTiles,
    notchAfterScroll,
    previewOrder,
    type Tile,
    TILE_HUE,
    TILE_PATH,
    tileForPath,
} from './browse-tiles.ts';

/**
 * The Browse hub's tiles (Task D6): Worbus for Android's capability rule, in the owner's order, with a missing tile
 * leaving no hole.
 *
 *     node --test src/renderer/features/browse/model/browse-tiles.harness.ts
 */

const all = { chart: true, lbBot: true, lbChart: true, picks: true };
const none = { chart: false, lbBot: false, lbChart: false, picks: false };

test('navidromeOnlyIsGenres', () => {
    assert.deepEqual(browseTiles(none), ['genres']);
});

test('tilesLeaveNoHole', () => {
    assert.deepEqual(browseTiles(all), ['genres', 'charts', 'picks', 'fresh', 'discover']);
    // lb-bot up but the hub proxies neither Deezer route nor the ListenBrainz chart.
    assert.deepEqual(browseTiles({ ...all, chart: false, lbChart: false, picks: false }), [
        'genres',
        'fresh',
        'discover',
    ]);
    // Deezer routes without lb-bot (not a state the hub produces, but a tile never appears without its source).
    assert.deepEqual(browseTiles({ ...none, picks: true }), ['genres', 'picks']);
});

test('lbChartAloneKeepsCharts', () => {
    assert.deepEqual(browseTiles({ ...none, lbChart: true }), ['genres', 'charts']);
});

test('previewDiscoverFirst', () => {
    assert.deepEqual(previewOrder(browseTiles(all)), [
        'discover',
        'fresh',
        'charts',
        'picks',
        'genres',
    ]);
    assert.deepEqual(previewOrder(['genres', 'fresh']), ['fresh', 'genres']);
});

test('tileForPath', () => {
    assert.equal(tileForPath('/browse'), null);
    assert.equal(tileForPath('/browse/charts'), 'charts');
    assert.equal(tileForPath('/browse/picks'), 'picks');
    assert.equal(tileForPath('/browse/genres'), 'genres');
    assert.equal(tileForPath('/fresh'), 'fresh');
    assert.equal(tileForPath('/fresh/following'), 'fresh');
    assert.equal(tileForPath('/explore'), 'discover');
    assert.equal(tileForPath('/library/genres'), null);
});

test('everyTileLeadsToItsOwnPage', () => {
    for (const tile of Object.keys(TILE_PATH) as Tile[]) {
        assert.equal(tileForPath(TILE_PATH[tile]), tile);
    }
});

test('tileHuesAreSeparated', () => {
    const firsts = Object.values(TILE_HUE).map(([a]) => a);
    for (let i = 0; i < firsts.length; i++) {
        for (let j = i + 1; j < firsts.length; j++) {
            const d = Math.abs(firsts[i] - firsts[j]);
            assert.ok(Math.min(d, 360 - d) >= 40, `${firsts[i]} and ${firsts[j]} are too close`);
        }
    }
});

test('theTileRowFoldsOnScrollAndDoesNotFlap', () => {
    // Folds past 48 px on a page with room, opens only back at the top.
    assert.equal(notchAfterScroll(false, { room: 900, scrollTop: 40 }), false);
    assert.equal(notchAfterScroll(false, { room: 900, scrollTop: 60 }), true);
    assert.equal(notchAfterScroll(true, { room: 900, scrollTop: 30 }), true);
    assert.equal(notchAfterScroll(true, { room: 900, scrollTop: 4 }), false);
    // A page that can barely scroll keeps the full row: folding would take its scroll away.
    assert.equal(notchAfterScroll(false, { room: 120, scrollTop: 60 }), false);
    // A carousel scrolling sideways (no vertical room) changes nothing.
    assert.equal(notchAfterScroll(true, { room: 0, scrollTop: 0 }), true);
    assert.equal(notchAfterScroll(false, { room: 0, scrollTop: 0 }), false);
});

// Walk, 2026-12-24: the row left on every dropped connection and came back, and the playlists under
// it moved 36 px each time; the same at every start.
test('theBrowseRowWaitsForAnAnswer', () => {
    const row = { answered: false, offered: false, remembered: true, setUp: true };
    assert.equal(browseRowShown(row), true, 'dropped, or starting: as last time');
    assert.equal(browseRowShown({ ...row, remembered: false }), false, 'never had one');
    assert.equal(browseRowShown({ ...row, setUp: false }), false, 'no server set up any more');
    assert.equal(browseRowShown({ ...row, answered: true }), false, 'an answer decides');
    assert.equal(browseRowShown({ ...row, answered: true, offered: true }), true);
});
