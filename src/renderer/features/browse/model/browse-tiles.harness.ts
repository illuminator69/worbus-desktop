import assert from 'node:assert/strict';
import test from 'node:test';

import { browseTiles, previewOrder } from './browse-tiles.ts';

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
