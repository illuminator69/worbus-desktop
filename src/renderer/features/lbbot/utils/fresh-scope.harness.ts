import assert from 'node:assert/strict';
import test from 'node:test';

import { applyFreshScope, hasArtistPlays, scopeInEffect } from './fresh-scope.ts';

/**
 * I-006: the Fresh feed's third scope, "Artists you play".
 *
 *     node --test src/renderer/features/lbbot/utils/fresh-scope.harness.ts
 */

const row = (name: string, owned: boolean, plays?: number, date = '2026-09-01') => ({
    artist: name,
    artistOwned: owned,
    releaseDate: date,
    releaseName: `${name} LP`,
    ...(plays === undefined ? {} : { artistPlays: plays }),
});

const rows = [
    row('A', true, 0),
    row('B', false, 40, '2026-09-02'),
    row('C', true, 5, '2026-09-03'),
    row('D', false, 40, '2026-09-04'),
    row('E', false, 0),
];

test('hasArtistPlays: only a row with artistPlays > 0 offers the scope (0 and absent say nothing)', () => {
    assert.equal(hasArtistPlays(rows), true);
    assert.equal(hasArtistPlays([row('A', true, 0), row('B', false, 0)]), false);
    assert.equal(hasArtistPlays([row('A', true), row('B', false)]), false);
    assert.equal(hasArtistPlays([row('A', true, 0), row('B', false, 2)]), true);
    assert.equal(hasArtistPlays([]), false);
    assert.equal(hasArtistPlays(undefined), false);
});

test('plays scope keeps artistPlays > 0, most played first, newest breaking ties', () => {
    const out = applyFreshScope(rows, 'plays');
    assert.deepEqual(
        out.map((r) => r.artist),
        ['D', 'B', 'C'],
    );
});

test('a row without the field counts as 0 in the plays scope', () => {
    assert.deepEqual(applyFreshScope([row('A', true), row('B', false, 3)], 'plays').length, 1);
});

test('mine keeps owned artists, all keeps everything; neither reorders', () => {
    assert.deepEqual(
        applyFreshScope(rows, 'mine').map((r) => r.artist),
        ['A', 'C'],
    );
    assert.equal(applyFreshScope(rows, 'all').length, 5);
});

test('scopeInEffect: a stored "plays" falls back to "mine" when no row can support it', () => {
    assert.equal(scopeInEffect('plays', false), 'mine');
    assert.equal(scopeInEffect('plays', true), 'plays');
    assert.equal(scopeInEffect('all', false), 'all');
    assert.equal(scopeInEffect('mine', false), 'mine');
});

// Follow an artist (I-007): the fourth scope.
test('following keeps a row whose credited artists meet the followed set, and none without one', () => {
    const followed = new Set(['m1']);
    const scoped = [
        { ...row('F', false), artistMbids: ['m1'] },
        { ...row('G', true), artistMbids: ['m2', 'm1'] },
        { ...row('H', true), artistMbids: ['m2'] },
        row('I', true),
    ];
    assert.deepEqual(
        applyFreshScope(scoped, 'following', followed).map((r) => r.artist),
        ['F', 'G'],
    );
    assert.deepEqual(applyFreshScope(scoped, 'following', new Set()), []);
});

test('scopeInEffect: a stored "following" reads as "mine" while nobody is followed', () => {
    assert.equal(scopeInEffect('following', false, false), 'mine');
    assert.equal(scopeInEffect('following', false, true), 'following');
    assert.equal(scopeInEffect('following', true), 'mine');
});
