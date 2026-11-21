import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { toFreshFeed } from './fresh-releases-body.ts';

/**
 * Cover fix (2026-11-21): the Fresh feed as the renderer gets it. `hasCover` must survive the hop
 * through main (the allow-list used to drop it, so the shelf never saw "no art"), and an absent
 * flag must stay absent: absent is "lb-bot did not say", never false.
 *
 *     node --test src/main/features/core/lbbot/fresh-releases-body.harness.ts
 */

const row = (patch: Record<string, unknown> = {}) => ({
    artist: 'A',
    coverUrl: '',
    releaseGroupMbid: 'rg',
    releaseName: 'R',
    ...patch,
});

const first = (patch: Record<string, unknown>) => toFreshFeed({ releases: [row(patch)] })!;

test('hasCover false and true pass through', () => {
    assert.equal(first({ hasCover: false }).releases[0].hasCover, false);
    assert.equal(first({ hasCover: true }).releases[0].hasCover, true);
});

test('an absent hasCover stays absent, and a non-boolean is dropped', () => {
    for (const patch of [{}, { hasCover: 'no' }, { hasCover: 0 }, { hasCover: null }]) {
        const release = first(patch).releases[0];
        assert.equal('hasCover' in release, false, JSON.stringify(patch));
    }
});

test('the rest of the row and the totals are as before', () => {
    const feed = toFreshFeed({
        releases: [row({ artistPlays: 3, releaseOwned: true }), 'junk', null],
        total: 9,
        truncated: true,
    })!;
    assert.equal(feed.releases.length, 1);
    assert.equal(feed.releases[0].artistPlays, 3);
    assert.equal(feed.releases[0].releaseOwned, true);
    assert.deepEqual([feed.total, feed.truncated], [9, true]);
    assert.equal(toFreshFeed({}), null);
    assert.equal(toFreshFeed(null), null);
});

test('the handler maps the feed through toFreshFeed', () => {
    const main = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
    assert.match(main, /toFreshFeed\(data\)/);
});
