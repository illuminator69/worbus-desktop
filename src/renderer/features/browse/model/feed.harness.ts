import assert from 'node:assert/strict';
import test from 'node:test';

import { feedState, feedTiles, lbChartTiles } from './feed.ts';

/**
 * The tiles of a Charts or Editors' picks page (Task D7).
 *
 *     node --test src/renderer/features/browse/model/feed.harness.ts
 */

const album = (n: number, over: Record<string, unknown> = {}) => ({
    artist: `Artist ${n}`,
    coverUrl: '',
    releaseAlbumId: '',
    releaseOwned: false,
    rgid: `rg-${n}`,
    title: `Title ${n}`,
    ...over,
});

test('rankOnChartsOnly', () => {
    const rows = [album(1), album(2)];
    assert.deepEqual(
        feedTiles(rows, 'chart').map((t) => t.rank),
        [1, 2],
    );
    assert.deepEqual(
        feedTiles(rows, 'editorial').map((t) => t.rank),
        [null, null],
    );
});

test('dedupeByRgid', () => {
    const rows = [album(1), album(2, { rgid: 'rg-1', title: 'Other' }), album(3)];
    assert.equal(feedTiles(rows, 'chart').length, 2);
});

test('dedupeByNameWhenNoRgid', () => {
    const rows = [
        album(1, { rgid: '' }),
        album(1, { rgid: '', title: ' TITLE 1 ' }),
        album(2, { rgid: '' }),
    ];
    assert.equal(feedTiles(rows, 'editorial').length, 2);
});

test('cap50', () => {
    const rows = Array.from({ length: 80 }, (_, i) => album(i));
    assert.equal(feedTiles(rows, 'chart').length, 50);
});

test('lbChartRanksByOrder', () => {
    const tiles = lbChartTiles({
        albums: [
            { ...album(1), artistMbids: [], plays: 9 },
            { ...album(2), artistMbids: [], plays: 5 },
        ],
    });
    assert.deepEqual(
        tiles.map((t) => t.rank),
        [1, 2],
    );
});

test('badgeFromReleaseOwned', () => {
    const tiles = feedTiles([album(1, { releaseOwned: true }), album(2)], 'chart');
    assert.deepEqual(
        tiles.map((t) => t.badge),
        ['inLibrary', 'notInLibrary'],
    );
});

test('failedFetchIsNotAnEmptyFeed', () => {
    const base = {
        away: false,
        isError: false,
        isLoading: false,
        isPlaceholderData: false,
        tiles: 0,
    };
    // lb-bot's fail-soft readers answer null when the hub or lb-bot did not.
    assert.equal(feedState({ ...base, data: null }), 'failed');
    assert.equal(feedState({ ...base, data: undefined, isError: true }), 'failed');
    assert.equal(feedState({ ...base, data: { albums: [] } }), 'empty');
    assert.equal(feedState({ ...base, data: { albums: [] }, tiles: 0 }), 'empty');
    assert.equal(feedState({ ...base, data: { albums: [{}] }, tiles: 3 }), 'tiles');
    assert.equal(feedState({ ...base, data: undefined, isLoading: true }), 'loading');
    // A pressed Retry is drawn as loading, over a failure of either kind, until its answer is in.
    assert.equal(feedState({ ...base, data: null, retrying: true }), 'loading');
    assert.equal(feedState({ ...base, data: undefined, isError: true, retrying: true }), 'loading');
    // The previous genre's tiles stay (dimmed) while the next one loads.
    assert.equal(
        feedState({ ...base, data: { albums: [{}] }, isPlaceholderData: true, tiles: 3 }),
        'tiles',
    );
    assert.equal(feedState({ ...base, data: { albums: [] }, isPlaceholderData: true }), 'tiles');
});

// B-584 (contract C5), desktop's half: lb-bot now answers 502 {"error": "Deezer unavailable: ..."} for
// the editorial route when Deezer failed. The main process's reader is fail-soft (a non-2xx is
// `data: null`), so Editors' picks draws Retry for it, never "Nothing here for this genre."; only a
// 200 that really carries no albums is empty. The same function draws both Charts and Editors' picks.
test('B-584: a failed editorial answer is Retry, an answered empty one is "Nothing here"', () => {
    const base = {
        away: false,
        isError: false,
        isLoading: false,
        isPlaceholderData: false,
        tiles: 0,
    };
    assert.equal(feedState({ ...base, data: null }), 'failed');
    assert.equal(feedState({ ...base, data: null, retrying: true }), 'loading', 'Retrying…');
    assert.equal(feedState({ ...base, data: { albums: [] } }), 'empty');
});

// Walk, 2026-12-24 (B-688): started with the server off, Charts said "Nothing here for this genre."
test('nothingIsSaidOnlyAfterAnAnswer', () => {
    const base = {
        away: true,
        isError: false,
        isLoading: false,
        isPlaceholderData: false,
        tiles: 0,
    };
    // Not asked, or asked and not answered: the server is away, and Retry could not help.
    assert.equal(feedState({ ...base, data: undefined }), 'away');
    assert.equal(feedState({ ...base, data: null }), 'away');
    assert.equal(feedState({ ...base, data: undefined, isError: true }), 'away');
    // Another genre's tiles are not this one's answer, and none is on its way.
    assert.equal(
        feedState({ ...base, data: { albums: [{}] }, isPlaceholderData: true, tiles: 3 }),
        'away',
    );
    // What it answered before it left stands.
    assert.equal(feedState({ ...base, data: { albums: [{}] }, tiles: 3 }), 'tiles');
    assert.equal(feedState({ ...base, data: { albums: [] } }), 'empty');
    // Reachable and never asked is a failure to retry, not an empty list.
    assert.equal(feedState({ ...base, away: false, data: undefined }), 'failed');
});

// Review, 2026-12-24: each normal start said for a moment that the server could not be reached.
test('a feed with no answer waits while the app is connecting', () => {
    const start = {
        away: true,
        connecting: true,
        data: undefined,
        isError: false,
        isLoading: false,
        isPlaceholderData: false,
        tiles: 0,
    };
    assert.equal(feedState(start), 'loading');
    assert.equal(feedState({ ...start, connecting: false }), 'away');
    // What it answered before stands meanwhile.
    assert.equal(feedState({ ...start, data: { albums: [1] }, tiles: 1 }), 'tiles');
});
