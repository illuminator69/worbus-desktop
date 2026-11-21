import assert from 'node:assert/strict';
import test from 'node:test';

import { isLbBotNonAnswer, shouldPersistLbBotQuery } from './persisted-queries.ts';

/**
 * A failed refetch must not drop the last good body from the next snapshot (the
 * offline behaviour the overrides map and the listening summary promise).
 *
 *     node --test src/renderer/features/lbbot/utils/persisted-queries.harness.ts
 */

const q = (kind: string, status: string, data: unknown, ageMs = 1000) =>
    ({
        queryKey: ['lbbot', kind],
        state: { data, dataUpdatedAt: Date.now() - ageMs, status },
    }) as never;

test('a success persists', () => {
    assert.equal(shouldPersistLbBotQuery(q('overrides', 'success', { byNdId: {} })), true);
});

test('an errored refetch that still holds good data keeps persisting', () => {
    assert.equal(shouldPersistLbBotQuery(q('overrides', 'error', { byNdId: {} })), true);
    assert.equal(shouldPersistLbBotQuery(q('listening-summary', 'error', { totals: {} })), true);
});

test('an error with no data, or a pending query, does not persist', () => {
    assert.equal(shouldPersistLbBotQuery(q('overrides', 'error', undefined)), false);
    assert.equal(shouldPersistLbBotQuery(q('overrides', 'pending', undefined)), false);
});

test('the age window still applies, and unlisted kinds never persist', () => {
    assert.equal(shouldPersistLbBotQuery(q('overrides', 'error', {}, 40 * 86_400_000)), false);
    assert.equal(shouldPersistLbBotQuery(q('listening-recent', 'success', {})), false);
});

// Clips by identity: the tracklist key gained a shape segment ('rec'), so entries persisted before the
// rows carried a recording id are not hydrated into it. The kind is still the second segment, so the
// non-answer and persistence rules read it as before.
test('the tracklist key with its shape segment is still read by kind', () => {
    const key = ['lbbot', 'tracklist', 'rel-1', 'rec'];
    assert.equal(isLbBotNonAnswer(key, { tracks: [] }), true);
    assert.equal(isLbBotNonAnswer(key, { tracks: [{ title: 'T' }] }), false);
    const query = (data: unknown) =>
        ({
            queryKey: key,
            state: { data, dataUpdatedAt: Date.now() - 1000, status: 'success' },
        }) as never;
    assert.equal(shouldPersistLbBotQuery(query({ tracks: [{ title: 'T' }] })), true);
    assert.equal(shouldPersistLbBotQuery(query({ tracks: [] })), false);
});
