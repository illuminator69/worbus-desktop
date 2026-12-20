import assert from 'node:assert/strict';
import test from 'node:test';

import { type ActiveFill, ledgerRowOf, useActiveFillsStore } from './active-fills.store.ts';

/**
 * B-650 / S-161 (contract C-9): the persisted fill ledger and the refusal's three fields. A row
 * persisted before the fields existed loads and reads as "not known" (no headline, no button); a
 * `refusal` of "" from lb-bot replaces the last one (every other "" is a poll that knows less).
 *
 *     node --test src/renderer/features/lbbot/stores/active-fills.store.harness.ts
 */

/** A row as an older build persisted it: none of the B-650 fields. */
const OLD_ROW: ActiveFill = {
    album: 'Album',
    artist: 'Artist',
    failureKind: 'no_source',
    outcome: 'failed',
    quality: '',
    reason: 'Nobody had it.',
    releaseMbid: 'rel',
    rgid: 'rg',
    settled: true,
    startedAt: 1,
    state: 'failed',
};

test('an old persisted row reads as not known', () => {
    const row = ledgerRowOf(OLD_ROW);
    assert.equal(row.refusal, '');
    assert.equal(row.forceable, false);
    assert.equal(row.overruleNames, false);
    assert.equal(row.failureKind, 'no_source');
});

test('a row that carries them reads them', () => {
    const row = ledgerRowOf({
        ...OLD_ROW,
        forceable: true,
        overruleNames: true,
        refusal: 'other_versions',
    });
    assert.equal(row.refusal, 'other_versions');
    assert.equal(row.forceable, true);
    assert.equal(row.overruleNames, true);
});

test('describe writes a refusal of "" over the last one, and false over true', () => {
    useActiveFillsStore.setState({
        fills: { rg: { ...OLD_ROW, forceable: true, refusal: 'other_versions' } },
    });
    const { describe } = useActiveFillsStore.getState().actions;
    describe('rg', { forceable: false, refusal: '' });
    const fill = useActiveFillsStore.getState().fills.rg;
    assert.equal(fill.refusal, '');
    assert.equal(fill.forceable, false);
});

test('describe still ignores the other empty strings (a poll that knows less)', () => {
    useActiveFillsStore.setState({ fills: { rg: { ...OLD_ROW } } });
    useActiveFillsStore.getState().actions.describe('rg', { album: '', reason: '' });
    const fill = useActiveFillsStore.getState().fills.rg;
    assert.equal(fill.album, 'Album');
    assert.equal(fill.reason, 'Nobody had it.');
});
