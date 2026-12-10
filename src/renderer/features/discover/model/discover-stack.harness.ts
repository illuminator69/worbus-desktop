import assert from 'node:assert/strict';
import test from 'node:test';

import { discoverStack, reasonLine } from './discover-stack.ts';

/**
 * Discover's stack of music the library does not hold (Task D8), a port of Worbus for Android's
 * `DiscoverStackTest` with a fifth source, the weekly playlists.
 *
 *     node --test src/renderer/features/discover/model/discover-stack.harness.ts
 */

const fresh = (id: string, over: Record<string, unknown> = {}) => ({
    artist: `Artist ${id}`,
    artistOwned: true,
    coverUrl: `https://caa/${id}`,
    releaseGroupMbid: `rg-${id}`,
    releaseName: `Release ${id}`,
    releaseOwned: false,
    ...over,
});
const similar = (id: string, owned = false) => ({
    artistId: owned ? `nd-${id}` : '',
    mbid: `mb-${id}`,
    name: `Similar ${id}`,
    owned,
});
const album = (id: string, owned = false, over: Record<string, unknown> = {}) => ({
    artist: `Artist ${id}`,
    coverUrl: '',
    releaseOwned: owned,
    rgid: `rg-${id}`,
    title: `Album ${id}`,
    ...over,
});
const weekly = (id: string, over: Record<string, unknown> = {}) => ({
    album: `Weekly ${id}`,
    artist: `Artist ${id}`,
    coverUrl: '',
    groupId: `g-${id}`,
    missingCount: 4,
    rgid: `rg-${id}`,
    ...over,
});
const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

const full = {
    chart: range(5).map((i) => album(`c${i}`)),
    chartGenreName: '',
    fresh: range(5).map((i) => fresh(`f${i}`)),
    picks: range(5).map((i) => album(`e${i}`)),
    similar: range(5).map((i) => similar(`s${i}`)),
    similarSeed: 'Wolf Alice',
    weekly: range(5).map((i) => weekly(`w${i}`)),
};
const keys = (src: Parameters<typeof discoverStack>[0], limit?: number) =>
    discoverStack(src, limit).map((e) => e.key);

test('dealtRoundRobinWithEachSourcesCap', () => {
    assert.deepEqual(keys(full), [
        'fresh:rg-f1',
        'similar:mb-s1',
        'chart:rg-c1',
        'picked:rg-e1',
        'weekly:rg-w1',
        'fresh:rg-f2',
        'similar:mb-s2',
        'chart:rg-c2',
        'picked:rg-e2',
        'weekly:rg-w2',
        'fresh:rg-f3',
        'similar:mb-s3',
    ]);
});

test('everyRowSaysWhy', () => {
    const stack = discoverStack(full);
    assert.deepEqual(stack[0].reason, { artist: 'Artist f1', kind: 'fresh' });
    assert.deepEqual(stack[1].reason, { kind: 'similar', seed: 'Wolf Alice' });
    assert.deepEqual(stack[2].reason, { genre: '', kind: 'chart', rank: 1 });
    assert.deepEqual(stack[3].reason, { kind: 'picked' });
    assert.deepEqual(stack[4].reason, { kind: 'weekly' });
    for (const e of stack) assert.ok(reasonLine(e.reason).length > 0);
});

test('ownedItemsNeverAppear', () => {
    const src = {
        chart: [album('c-owned', true), album('c-new')],
        chartGenreName: '',
        fresh: [
            fresh('owned', { releaseOwned: true }),
            fresh('stranger', { artistOwned: false }),
            fresh('ok'),
        ],
        picks: [album('e-owned', true)],
        similar: [similar('have', true), similar('new')],
        similarSeed: 'Seed',
        weekly: [weekly('none', { missingCount: 0 })],
    };
    assert.deepEqual(keys(src), ['fresh:rg-ok', 'similar:mb-new', 'chart:rg-c-new']);
});

test('anEmptySourceLeavesNoHole', () => {
    const src = { ...full, chart: [], fresh: [], weekly: [] };
    assert.deepEqual(keys(src), [
        'similar:mb-s1',
        'picked:rg-e1',
        'similar:mb-s2',
        'picked:rg-e2',
        'similar:mb-s3',
    ]);
    assert.deepEqual(
        keys({
            chart: [],
            chartGenreName: '',
            fresh: [],
            picks: [],
            similar: [],
            similarSeed: '',
            weekly: [],
        }),
        [],
    );
});

test('noSeedNoSimilarRows', () => {
    const stack = discoverStack({ ...full, similarSeed: '' });
    assert.ok(stack.every((e) => e.reason.kind !== 'similar'));
    assert.equal(stack.length, 3 + 2 + 2 + 2);
});

test('theLimitHolds', () => {
    assert.equal(discoverStack(full, 4).length, 4);
    assert.equal(discoverStack(full).length, 12);
});

test('weeklyJoinsTheDeal', () => {
    const only = { ...full, chart: [], fresh: [], picks: [], similar: [] };
    assert.deepEqual(keys(only), ['weekly:rg-w1', 'weekly:rg-w2']);
    // No rgid: keyed by the group.
    assert.deepEqual(keys({ ...only, weekly: [weekly('x', { rgid: '' })] }), ['weekly:g-x']);
});

test('chartReasonCarriesRank', () => {
    // The rank is the album's place in the feed, owned albums counted.
    const chart = [album('a', true), album('b'), album('c')];
    const stack = discoverStack({ ...full, chart, chartGenreName: 'Rock' }).filter(
        (e) => e.reason.kind === 'chart',
    );
    assert.deepEqual(
        stack.map((e) => e.reason),
        [
            { genre: 'Rock', kind: 'chart', rank: 2 },
            { genre: 'Rock', kind: 'chart', rank: 3 },
        ],
    );
});

test('chartKeysFallBackToTitleAndArtist', () => {
    const chart = [album('n', false, { rgid: '' })];
    assert.deepEqual(keys({ ...full, chart, fresh: [], picks: [], similar: [], weekly: [] }), [
        'chart:Album n\u0000Artist n',
    ]);
});

test('artistRowsHaveNoGet', () => {
    for (const e of discoverStack(full)) {
        assert.equal(e.action, e.isArtist ? 'open' : 'get');
    }
    assert.ok(discoverStack(full).some((e) => e.isArtist));
});

test('theReasonLines', () => {
    assert.equal(reasonLine({ artist: 'Kiosk', kind: 'fresh' }), 'New from Kiosk');
    assert.equal(reasonLine({ kind: 'similar', seed: 'Wolf Alice' }), 'Similar to Wolf Alice');
    assert.equal(reasonLine({ genre: 'Rock', kind: 'chart', rank: 3 }), 'On the chart · Rock #3');
    assert.equal(reasonLine({ genre: '', kind: 'chart', rank: 3 }), 'On the chart · #3');
    assert.equal(reasonLine({ kind: 'picked' }), "Picked by Deezer's editors");
    assert.equal(reasonLine({ kind: 'weekly' }), 'In your weekly playlist');
});
