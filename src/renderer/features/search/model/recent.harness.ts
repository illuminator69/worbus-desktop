import assert from 'node:assert/strict';
import test from 'node:test';

import { pushRecent, removeRecent } from './recent.ts';

/**
 * Recent searches (Task D4): normalised (trim, case-fold), newest first, deduped, at most 20 kept.
 *
 *     node --test src/renderer/features/search/model/recent.harness.ts
 */

test('pushRecentDedupes', () => {
    assert.deepEqual(pushRecent(['moth', 'fever'], ' Fever '), ['fever', 'moth']);
    assert.deepEqual(pushRecent([], '  '), []);
    assert.deepEqual(pushRecent(['a'], 'b'), ['b', 'a']);
});

test('pushRecentCaps20', () => {
    let list: string[] = [];
    for (let i = 0; i < 30; i++) list = pushRecent(list, `q${i}`);
    assert.equal(list.length, 20);
    assert.equal(list[0], 'q29');
    assert.equal(list[19], 'q10');
});

test('removeRecent', () => {
    assert.deepEqual(removeRecent(['b', 'a'], ' A '), ['b']);
    assert.deepEqual(removeRecent(['b'], 'zzz'), ['b']);
});
