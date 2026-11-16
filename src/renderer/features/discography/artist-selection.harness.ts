import assert from 'node:assert/strict';
import test from 'node:test';

import type { DiscographyItem } from './discography-model.ts';

import { addedSentence, getArtistSelection, toggleChoice } from './artist-selection.ts';

/**
 * Discovery stage 2, Task D4: "Get this artist" offers an artist's missing albums for the
 * wishlist, albums first, at most twenty checked and checkable, and ends with one sentence.
 *
 *     node --test src/renderer/features/discography/artist-selection.harness.ts
 */

const item = (over: Partial<DiscographyItem> & { key: string }): DiscographyItem => ({
    addedAt: null,
    albumId: null,
    fill: null,
    gap: null,
    kind: 'album',
    lbPlays: null,
    lbPopular: false,
    ownership: 'missing',
    plays: 0,
    rgid: `rg-${over.key}`,
    title: over.key,
    year: 2000,
    ...over,
});

const keys = (items: DiscographyItem[]) => items.map((entry) => entry.key);

test('missing_albums_first_then_the_rest', () => {
    const { items } = getArtistSelection([
        item({ albumId: 'al', key: 'owned', ownership: 'owned' }),
        item({ albumId: 'al2', key: 'partly', ownership: 'partly' }),
        item({ key: 'syncing', ownership: 'syncing' }),
        item({ key: 'no-id', rgid: '' }),
        item({ key: 'ep-new', kind: 'ep', year: 2024 }),
        item({ key: 'album-old', year: 1999 }),
        item({ key: 'album-new', year: 2020 }),
        item({ key: 'live', kind: 'live', lbPlays: 5000, year: 2010 }),
    ]);
    // Only what the library lacks and lb-bot can name; Album kind first, then the rest, each part
    // by ListenBrainz plays when known (the live album), else newest first.
    assert.deepEqual(keys(items), ['album-new', 'album-old', 'live', 'ep-new']);
});

test('ordered_by_listenbrainz_plays_when_known', () => {
    const { items } = getArtistSelection([
        item({ key: 'new-quiet', lbPlays: 3, year: 2024 }),
        item({ key: 'old-loud', lbPlays: 900, year: 1990 }),
        item({ key: 'uncounted', year: 2025 }),
    ]);
    assert.deepEqual(keys(items), ['old-loud', 'new-quiet', 'uncounted']);
});

test('the_first_twenty_checked_of_thirty_five', () => {
    const many = Array.from({ length: 35 }, (_, i) => item({ key: `k${i}`, year: 2035 - i }));
    const { checked, items } = getArtistSelection(many);
    assert.equal(items.length, 35);
    assert.equal(checked.size, 20);
    assert.deepEqual([...checked], keys(items).slice(0, 20));
    // A twenty-first cannot be checked; unchecking one frees a place.
    const full = toggleChoice(checked, 'k30', 20);
    assert.equal(full.has('k30'), false);
    assert.equal(full.size, 20);
    const freed = toggleChoice(checked, 'k0', 20);
    assert.equal(freed.size, 19);
    assert.equal(toggleChoice(freed, 'k30', 20).has('k30'), true);
    // Not mutated.
    assert.equal(checked.size, 20);
});

test('a_smaller_max', () => {
    const { checked } = getArtistSelection(
        [item({ key: 'a' }), item({ key: 'b' }), item({ key: 'c' })],
        2,
    );
    assert.equal(checked.size, 2);
});

test('albums_already_on_the_wishlist_are_left_out', () => {
    const { items } = getArtistSelection(
        [item({ key: 'a' }), item({ key: 'b' })],
        20,
        new Set(['rg-a']),
    );
    assert.deepEqual(keys(items), ['b']);
});

test('one_sentence_at_the_end', () => {
    assert.equal(addedSentence(18, 2), 'Added 18 albums. 2 could not be added.');
    assert.equal(addedSentence(1, 0), 'Added 1 album.');
    assert.equal(addedSentence(0, 1), 'Added 0 albums. 1 could not be added.');
    assert.equal(addedSentence(3, 0), 'Added 3 albums.');
});
