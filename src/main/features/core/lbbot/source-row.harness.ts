import assert from 'node:assert/strict';
import test from 'node:test';

import { toSource } from './source-row.ts';

/**
 * B-650 / S-161 (contract C-7): main's rebuild of one `/lb/album/sources` row. lb-bot marks a folder
 * whose files are named as other versions with `otherVersions: true` and appends its label to the
 * row's `flags` (the wire key; there is no `risks`). The app knows the row by `otherVersions`, and
 * shows the label as sent.
 *
 *     node --test src/main/features/core/lbbot/source-row.harness.ts
 */

const LABEL = "files named as other versions of the album's tracks";

const row = (over: Record<string, unknown> = {}) => ({
    albumMatchOk: true,
    coverageDetail: { haveTracks: 12, totalTracks: 12, unmatched: [] },
    coverageFull: true,
    fileCount: 12,
    flags: [],
    folder: 'Music\\Artist\\Album',
    id: 0,
    peer: 'bob',
    rank: 1,
    recommended: true,
    ...over,
});

test('a flagged row keeps otherVersions and the label lb-bot sent in flags', () => {
    const [source] = toSource(
        row({
            coverageFull: false,
            flags: ['live', LABEL],
            otherVersions: true,
            recommended: false,
        }),
    );
    assert.equal(source.otherVersions, true);
    assert.deepEqual(source.flags, ['live', LABEL]);
    assert.equal(source.coverageFull, false);
    assert.equal(source.recommended, false);
});

test('otherVersions false arrives as false', () => {
    const [source] = toSource(row({ otherVersions: false }));
    assert.equal(source.otherVersions, false);
});

test('an lb-bot that sends no otherVersions leaves it absent (not known)', () => {
    const [source] = toSource(row());
    assert.equal('otherVersions' in source, false);
    assert.equal(toSource(row({ otherVersions: 'true' }))[0].otherVersions, undefined);
});

test('a row that is not an object is dropped', () => {
    assert.deepEqual(toSource(null), []);
    assert.deepEqual(toSource('x'), []);
});
