import assert from 'node:assert/strict';
import test from 'node:test';

import { fillFrameToStatus } from './fill-frame-status.ts';

/**
 * B-650 / S-161 (contract C-9): a hub `fill` frame read as a status. The hub copies `refusal`
 * whenever lb-bot's payload has it (the empty string included) and `forceable` / `overruleNames`
 * as booleans; a frame from an older hub carries none of them, and then they stay absent, so the
 * ledger keeps the last said value (`nextFillExtras`).
 *
 *     node --test src/renderer/features/lbbot/utils/fill-frame-status.harness.ts
 */

const frame = (over: Record<string, unknown> = {}) => ({
    album: 'Album',
    failureKind: 'no_source',
    key: 'rg',
    kind: 'album' as const,
    releaseMbid: 'rel',
    rgid: 'rg',
    source: 'bob',
    state: 'failed',
    ...over,
});

test('a frame carrying the three fields gives them to the status', () => {
    const status = fillFrameToStatus(
        frame({ forceable: true, overruleNames: false, refusal: 'other_versions' }),
    );
    assert.equal(status.refusal, 'other_versions');
    assert.equal(status.forceable, true);
    assert.equal(status.overruleNames, false);
});

test('refusal "" and forceable false arrive as such', () => {
    const status = fillFrameToStatus(frame({ forceable: false, refusal: '' }));
    assert.equal(status.refusal, '');
    assert.equal(status.forceable, false);
});

test("an older hub's frame without them leaves them absent", () => {
    const status = fillFrameToStatus(frame());
    assert.equal('refusal' in status, false);
    assert.equal('forceable' in status, false);
    assert.equal('overruleNames' in status, false);
});

test('the rest of the frame reads as before', () => {
    const status = fillFrameToStatus(frame({ allFiles: true, leftOut: 2, state: 'bogus' }));
    assert.equal(status.state, 'unknown');
    assert.equal(status.allFiles, true);
    assert.equal(status.leftOut, 2);
    assert.equal(status.failureKind, 'no_source');
});
