import assert from 'node:assert/strict';
import test from 'node:test';

import { toFillStatus } from './fill-status.ts';

/**
 * B-650 / S-161 (contract C-5, C-9): main's rebuild of a fill status (`/lb/album/status`, each row of
 * `/lb/fills`, the cancel answer). The renderer only ever sees what this returns, so a field it
 * drops is a field no screen has, whatever the renderer's types say (review, Item 4, Lane D).
 *
 *     node --test src/main/features/core/lbbot/fill-status.harness.ts
 */

const body = (over: Record<string, unknown> = {}) => ({
    album: 'Album',
    artist: 'Artist',
    failureKind: 'no_source',
    reason: 'The folder you picked holds other versions of the tracks.',
    releaseMbid: 'rel',
    retryable: true,
    rgid: 'rg',
    source: 'bob',
    state: 'failed',
    ...over,
});

test('a refused fill carries refusal, forceable and overruleNames through main', () => {
    const status = toFillStatus(
        body({ forceable: true, overruleNames: false, refusal: 'other_versions' }),
    );
    assert.equal(status.refusal, 'other_versions');
    assert.equal(status.forceable, true);
    assert.equal(status.overruleNames, false);
    assert.equal(status.failureKind, 'no_source');
});

test('a value present replaces: false and the empty string arrive as such', () => {
    const status = toFillStatus(body({ forceable: false, overruleNames: true, refusal: '' }));
    assert.equal(status.refusal, '');
    assert.equal(status.forceable, false);
    assert.equal(status.overruleNames, true);
});

test('an lb-bot that sends none of them adds none: absent is not false', () => {
    const status = toFillStatus(body());
    assert.equal('refusal' in status, false);
    assert.equal('forceable' in status, false);
    assert.equal('overruleNames' in status, false);
});

test('a value of the wrong type is absent, never coerced', () => {
    const status = toFillStatus(body({ forceable: 'yes', overruleNames: 1, refusal: 7 }));
    assert.equal('refusal' in status, false);
    assert.equal('forceable' in status, false);
    assert.equal('overruleNames' in status, false);
});

test('allFiles and leftOut keep their own rule beside the new fields', () => {
    const status = toFillStatus(body({ allFiles: true, leftOut: 0, refusal: '' }));
    assert.equal(status.allFiles, true);
    assert.equal(status.leftOut, 0);
});

test('no body is the unknown status, with none of the fields', () => {
    const status = toFillStatus(null);
    assert.equal(status.state, 'unknown');
    assert.equal('refusal' in status, false);
});
