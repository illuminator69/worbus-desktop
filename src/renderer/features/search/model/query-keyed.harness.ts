import assert from 'node:assert/strict';
import test from 'node:test';

import { acceptAnswer } from './query-keyed.ts';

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
