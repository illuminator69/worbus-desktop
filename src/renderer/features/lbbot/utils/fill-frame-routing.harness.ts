import assert from 'node:assert/strict';
import test from 'node:test';

import { frameInvalidations } from './fill-frame-routing.ts';

/**
 * B-387, desktop's half (contract C5): a gap frame makes the open gaps box re-read.
 *     node --test src/renderer/features/lbbot/utils/fill-frame-routing.harness.ts
 */

test('a gap frame re-reads that gap (the open gaps box) and the ledger', () => {
    assert.deepEqual(frameInvalidations({ key: 'grp-1', kind: 'gap' }), [
        ['lbbot', 'gap', 'grp-1'],
        ['lbbot', 'fills'],
    ]);
});

test('a gap frame with no key still refreshes the ledger', () => {
    assert.deepEqual(frameInvalidations({ kind: 'gap' }), [['lbbot', 'fills']]);
});

test('a wishlist frame re-reads the wishlist; an album frame names no read', () => {
    assert.deepEqual(frameInvalidations({ key: 'x', kind: 'wishlist' }), [['lbbot', 'wishlist']]);
    assert.deepEqual(frameInvalidations({ key: 'rg', kind: 'album' }), []);
});
