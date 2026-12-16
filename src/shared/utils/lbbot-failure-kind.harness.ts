import assert from 'node:assert/strict';
import test from 'node:test';

import { toFailureKind } from './lbbot-failure-kind.ts';

/**
 * B-574 (contract C2):  node --test src/shared/utils/lbbot-failure-kind.harness.ts
 */

test('the kinds lb-bot sends are kept, filed_elsewhere included', () => {
    for (const kind of [
        'filed_elsewhere',
        'format_rejected',
        'mb_unavailable',
        'no_source',
        'placement_failed',
        'transfer_failed',
    ]) {
        assert.equal(toFailureKind(kind), kind);
    }
});

test('a kind this app has never heard of is empty, so it draws the generic line', () => {
    assert.equal(toFailureKind('something_new'), '');
    assert.equal(toFailureKind(undefined), '');
    assert.equal(toFailureKind(42), '');
});
