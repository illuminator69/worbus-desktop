import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import type { DiscographyItem } from './discography-model.ts';

import {
    addedSentence,
    addSequentially,
    getArtistSelection,
    getArtistSlot,
    slotLeaving,
    toggleChoice,
} from './artist-selection.ts';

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

test('an_album_already_listed_is_not_added', () => {
    assert.equal(
        addedSentence(2, 1, 1),
        'Added 2 albums. 1 could not be added. 1 was already on the wishlist.',
    );
    assert.equal(addedSentence(0, 0, 3), 'Added 0 albums. 3 were already on the wishlist.');
});

// Fix round, finding 3: the adds go one at a time, a thrown add counts as failed, progress per item.

test('adds_run_one_at_a_time', async () => {
    let inFlight = 0;
    let most = 0;
    const order: string[] = [];
    const progress: [number, number][] = [];
    const outcome = { a: 'added', b: 'listed', c: 'failed', d: 'throws', e: 'added' } as const;
    const result = await addSequentially(
        async (name: keyof typeof outcome) => {
            inFlight += 1;
            most = Math.max(most, inFlight);
            order.push(name);
            await new Promise((resolve) => setTimeout(resolve, 2));
            inFlight -= 1;
            if (outcome[name] === 'throws') throw new Error('hub down');
            return outcome[name] as 'added' | 'failed' | 'listed';
        },
        ['a', 'b', 'c', 'd', 'e'] as (keyof typeof outcome)[],
        (done, total) => progress.push([done, total]),
    );
    assert.equal(most, 1);
    assert.deepEqual(order, ['a', 'b', 'c', 'd', 'e']);
    assert.deepEqual(result, { added: 2, failed: 2, listed: 1 });
    assert.deepEqual(progress, [
        [1, 5],
        [2, 5],
        [3, 5],
        [4, 5],
        [5, 5],
    ]);
});

test('add_many_does_not_toast_and_runs_sequentially', () => {
    const src = readFileSync(new URL('../lbbot/hooks/use-lbbot.ts', import.meta.url), 'utf8');
    const body = /const addMany = useCallback\(([\s\S]*?)\n {4}\);/.exec(src);
    assert.ok(body, 'addMany');
    assert.ok(body[1].includes('addSequentially('), 'goes through addSequentially');
    assert.ok(!body[1].includes('toast'), 'no toast per add');
    assert.ok(!/\badd\(/.test(body[1]), 'not through the toasting add');
});

// Fix round (Ruling 11): the button's place is held, visible only once there is something to get.

test('the_get_button_slot', () => {
    assert.equal(getArtistSlot({ available: false, offered: 3, supported: true }), 'absent');
    assert.equal(getArtistSlot({ available: true, offered: 3, supported: false }), 'absent');
    // Before the answers (and when they offer nothing): the place is kept, unseen.
    assert.equal(getArtistSlot({ available: true, offered: 0, supported: true }), 'reserved');
    assert.equal(getArtistSlot({ available: true, offered: 2, supported: true }), 'shown');
    // B-504: answers in and nothing to get (a fully owned artist): no hidden 36 px slot for good.
    assert.equal(
        getArtistSlot({ available: true, loading: false, offered: 0, supported: true }),
        'absent',
    );
    assert.equal(
        getArtistSlot({ available: true, loading: true, offered: 0, supported: true }),
        'reserved',
    );
    assert.equal(
        getArtistSlot({ available: true, loading: false, offered: 2, supported: true }),
        'shown',
    );
});

test('the_slot_slides_out_instead_of_vanishing', () => {
    // B-504: reserved -> absent (the reads ended, nothing to get) collapses; it never jumps.
    assert.equal(slotLeaving(false, 'reserved', 'absent', false), true);
    // Known at mount (absent from the first frame): nothing leaves.
    assert.equal(slotLeaving(false, 'absent', 'absent', false), false);
    // Reduced motion: no leaving state, the slot just goes.
    assert.equal(slotLeaving(false, 'reserved', 'absent', true), false);
    // reserved -> shown: the real button takes the place, nothing shifts.
    assert.equal(slotLeaving(false, 'reserved', 'shown', false), false);
    // A leaving slot that is wanted again stops leaving.
    assert.equal(slotLeaving(true, 'absent', 'reserved', false), false);
    // Still absent: stays as it was until the timer ends it (the hook clears it).
    assert.equal(slotLeaving(true, 'absent', 'absent', false), true);
});
