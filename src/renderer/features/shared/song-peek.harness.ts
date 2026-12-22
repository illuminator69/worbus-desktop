import assert from 'node:assert/strict';
import test from 'node:test';

import {
    earlierCount,
    keepPeek,
    moreCount,
    openPeek,
    PEEK_SONGS,
    showEarlier,
    showMore,
} from './song-peek.ts';

/**
 *     node --test src/renderer/features/shared/song-peek.harness.ts
 */

test('a_thousand_songs_open_as_ten', () => {
    const peek = openPeek(1000, 411);
    assert.deepEqual(peek, { from: 411, to: 411 + PEEK_SONGS });
    assert.equal(earlierCount(peek), 50);
    assert.equal(moreCount(peek, 1000), 50);
});

test('near_the_end_it_shows_the_last_ten', () => {
    assert.deepEqual(openPeek(48, 47), { from: 38, to: 48 });
    assert.equal(moreCount(openPeek(48, 47), 48), 0);
});

test('a_short_or_empty_list_is_shown_whole', () => {
    assert.deepEqual(openPeek(4, 2), { from: 0, to: 4 });
    assert.deepEqual(openPeek(0, 3), { from: 0, to: 0 });
});

test('a_resume_point_that_is_no_number_or_out_of_range_starts_somewhere_real', () => {
    assert.deepEqual(openPeek(30, -1), { from: 0, to: 10 });
    assert.deepEqual(openPeek(30, Number.NaN), { from: 0, to: 10 });
    assert.deepEqual(openPeek(30, 900), { from: 20, to: 30 });
});

test('it_grows_by_fifty_and_stops_at_the_ends', () => {
    const total = 80;
    let peek = openPeek(total, 11);
    assert.equal(earlierCount(peek), 11);
    peek = showEarlier(peek);
    assert.deepEqual(peek, { from: 0, to: 21 });
    peek = showMore(peek, total);
    assert.deepEqual(peek, { from: 0, to: 71 });
    peek = showMore(peek, total);
    assert.deepEqual(peek, { from: 0, to: 80 });
    assert.equal(moreCount(peek, total), 0);
    assert.equal(earlierCount(peek), 0);
});

test('a_list_that_changes_under_it_keeps_the_place', () => {
    const peek = { from: 20, to: 30 };
    assert.equal(keepPeek(peek, 31), peek, 'grew: nothing moves');
    assert.deepEqual(keepPeek(peek, 25), { from: 15, to: 25 });
    assert.deepEqual(keepPeek(peek, 3), { from: 0, to: 3 });
    assert.deepEqual(keepPeek(peek, 0), { from: 0, to: 0 });
});
