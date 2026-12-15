import assert from 'node:assert/strict';
import test from 'node:test';

import { acceptAnswer, mayKeepRows, outsideHalf, termsSinceClear } from './query-keyed.ts';

/**
 * Answers are keyed by the query they were asked for (Task D2): an answer for an older query must never
 * fill the panel or the page for the newer one, however slow its source was.
 *
 *     node --test src/renderer/features/search/model/query-keyed.harness.ts
 */

test('staleAnswerIsDropped', () => {
    assert.equal(acceptAnswer('moth', 'mot'), false);
    assert.equal(acceptAnswer('mot', 'moth'), false);
    assert.equal(acceptAnswer('moth', ''), false);
});

test('sameQueryNormalised', () => {
    assert.equal(acceptAnswer(' Moth ', 'moth'), true);
    assert.equal(acceptAnswer('MOTH', ' moth'), true);
});

test('outsideHalfDropsStaleAnswer', () => {
    // 400 ms window: typed moved on, the debounced term did not, and the old answer is still cached.
    const h = outsideHalf({
        answer: { data: ['old'], isError: false },
        on: true,
        outsideTerm: 'mot',
        typed: 'moth',
        wants: true,
    });
    assert.deepEqual(h, { state: 'looking' });
    const e = outsideHalf({
        answer: { data: undefined, isError: true },
        on: true,
        outsideTerm: 'mot',
        typed: 'moth',
        wants: true,
    });
    assert.deepEqual(e, { state: 'looking' });
});

test('outsideHalfMapsTheAnswerForTheTypedTerm', () => {
    const base = { on: true, outsideTerm: 'moth', typed: ' Moth ', wants: true };
    assert.deepEqual(outsideHalf({ ...base, answer: { data: ['x'], isError: false } }), {
        items: ['x'],
        state: 'done',
    });
    assert.deepEqual(outsideHalf({ ...base, answer: { data: undefined, isError: true } }), {
        state: 'failed',
    });
    assert.deepEqual(outsideHalf({ ...base, answer: { data: undefined, isError: false } }), {
        state: 'looking',
    });
    assert.deepEqual(
        outsideHalf({ ...base, answer: { data: ['x'], isError: false }, wants: false }),
        {
            state: 'idle',
        },
    );
    assert.deepEqual(outsideHalf({ ...base, answer: { data: ['x'], isError: false }, on: false }), {
        state: 'looking',
    });
});

test('rowsOfAClearedWordAreNotKept', () => {
    let terms = termsSinceClear(new Set(), 'moth');
    terms = termsSinceClear(terms, '');
    terms = termsSinceClear(terms, 'w');
    assert.equal(mayKeepRows(terms, 'moth'), false);
    assert.equal(mayKeepRows(terms, 'w'), true);
});

test('rowsOfAnEarlierKeystrokeOfTheSameSearchAreKept', () => {
    let terms = termsSinceClear(new Set(), 'mot');
    terms = termsSinceClear(terms, ' Moth ');
    assert.equal(mayKeepRows(terms, 'mot'), true);
    assert.equal(mayKeepRows(terms, 'MOT'), true);
    assert.equal(termsSinceClear(terms, '  ').size, 0);
});

test('outsideHalfLooksWhileARetryIsOut', () => {
    const base = { on: true, outsideTerm: 'moth', typed: 'moth', wants: true };
    // The failed query stays failed while it refetches: the pressed Retry must still change the half.
    assert.deepEqual(
        outsideHalf({ ...base, answer: { data: undefined, isError: true, retrying: true } }),
        { state: 'looking' },
    );
    assert.deepEqual(
        outsideHalf({ ...base, answer: { data: undefined, isError: true, retrying: false } }),
        { state: 'failed' },
    );
});
