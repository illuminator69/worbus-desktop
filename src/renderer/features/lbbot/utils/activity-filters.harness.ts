import assert from 'node:assert/strict';
import test from 'node:test';

import type { LbBotActivityRequest } from '../../../../shared/utils/lbbot-activity.ts';
import type { LedgerRow } from '../stores/active-fills.store.ts';

import { LEDGER_MATCHES, withServerState } from './activity-filters.ts';

/**
 * B-439: Activity's chips read lb-bot's list for a request both know.
 *     node --test src/renderer/features/lbbot/utils/activity-filters.harness.ts
 */

const T0 = 1_700_000_000; // lb-bot's clock, epoch seconds

const ledgerRow = (patch: Partial<LedgerRow>): LedgerRow =>
    ({
        album: 'Album',
        artist: 'Artist',
        cancellable: false,
        failureKind: 'transfer_failed',
        groupId: '',
        isGap: false,
        key: 'rg-1',
        outcome: 'failed',
        reason: 'The download itself failed',
        releaseMbid: 'rel-1',
        retryable: true,
        rgid: 'rg-1',
        settled: true,
        sortAt: T0 * 1000,
        state: 'failed',
        ...patch,
    }) as LedgerRow;

const request = (patch: Partial<LbBotActivityRequest>): LbBotActivityRequest => ({
    album: 'Album',
    albumId: '',
    artist: 'Artist',
    failureKind: '',
    gapFill: false,
    groupId: '',
    reason: '',
    releaseMbid: 'rel-1',
    retryable: false,
    rgid: 'rg-1',
    state: 'verified',
    updatedAt: T0 + 60,
    ...patch,
});

test("a request lb-bot lists as verified is not under Didn't land because this device holds it failed", () => {
    const rows = withServerState([ledgerRow({})], [request({})]);
    assert.equal(rows.filter(LEDGER_MATCHES.failed).length, 0);
    assert.equal(rows.filter(LEDGER_MATCHES.done).length, 1);
    assert.equal(rows[0].key, 'rg-1'); // this device's row keeps its identity
});

test("this device's newer state is not overruled by lb-bot's older row", () => {
    const rows = withServerState([ledgerRow({ sortAt: (T0 + 120) * 1000 })], [request({})]);
    assert.equal(rows.filter(LEDGER_MATCHES.failed).length, 1);
});

test('lb-bot in flight (a retry from another client) moves a failed row to In flight', () => {
    const rows = withServerState([ledgerRow({})], [request({ state: 'downloading' })]);
    assert.equal(rows.filter(LEDGER_MATCHES.running).length, 1);
    assert.equal(rows.filter(LEDGER_MATCHES.failed).length, 0);
});

test('a row lb-bot does not list, or an unread list, stays as this device holds it', () => {
    const mine = [ledgerRow({})];
    assert.deepEqual(withServerState(mine, []), mine);
    assert.deepEqual(withServerState(mine, null), mine);
    assert.deepEqual(
        withServerState(mine, [request({ releaseMbid: 'other', rgid: 'rg-x' })]),
        mine,
    );
});

test('lb-bot failed: the failure and its words are lb-bot', () => {
    const rows = withServerState(
        [
            ledgerRow({
                outcome: 'running',
                settled: false,
                sortAt: T0 * 1000,
                state: 'downloading',
            }),
        ],
        [request({ failureKind: 'no_source', reason: 'Nobody shares it', state: 'failed' })],
    );
    assert.equal(rows[0].outcome, 'failed');
    assert.equal(rows[0].settled, true);
    assert.equal(rows[0].failureKind, 'no_source');
    assert.equal(rows[0].reason, 'Nobody shares it');
});
