import assert from 'node:assert/strict';
import test from 'node:test';

import type { LbBotActivityRequest } from '../../../../shared/utils/lbbot-activity.ts';
import type { LedgerRow } from '../stores/active-fills.store.ts';

import { describeFill } from '../fill-vocabulary.ts';
import {
    LEDGER_MATCHES,
    readDeclinedOpen,
    readSection,
    withServerState,
    writeDeclinedOpen,
    writeSection,
} from './activity-filters.ts';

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
    refusal: '',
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

// B-465: the chip and the declined fold survive a remount because they are in the URL.
test('a chosen chip is read back after a remount, All is not written, and a bad value is All', () => {
    const params = writeSection(new URLSearchParams('x=1'), 'failed');
    assert.equal(params.toString(), 'x=1&show=failed');
    assert.equal(readSection(new URLSearchParams(params.toString())), 'failed');
    assert.equal(writeSection(params, 'all').toString(), 'x=1');
    assert.equal(readSection(new URLSearchParams('show=nope')), 'all');
    assert.equal(readSection(new URLSearchParams('show=wishlist')), 'wishlist');
    // a page opened on another section as its start keeps that as its default
    assert.equal(readSection(new URLSearchParams(), 'needsYou'), 'needsYou');
    assert.equal(writeSection(new URLSearchParams(), 'needsYou', 'needsYou').toString(), '');
});

test('the wishlist declined fold is read back after a remount', () => {
    const open = writeDeclinedOpen(new URLSearchParams(), true);
    assert.equal(readDeclinedOpen(new URLSearchParams(open.toString())), true);
    assert.equal(writeDeclinedOpen(open, false).toString(), '');
    assert.equal(readDeclinedOpen(new URLSearchParams()), false);
});

// B-439 review C-1: a live row of this device keeps its Cancel button and its own state when lb-bot
// lists the same request as live too (lb-bot's updatedAt is later than the row's start time).
test("a running row joined with a live lb-bot row keeps Cancel and this device's state", () => {
    const mine = ledgerRow({
        cancellable: true,
        outcome: 'running',
        retryable: false,
        settled: false,
        sortAt: T0 * 1000,
        state: 'placing',
    });
    const [row] = withServerState([mine], [request({ state: 'downloading', updatedAt: T0 + 30 })]);
    assert.equal(row.cancellable, true);
    assert.equal(row.state, 'placing');
    assert.deepEqual(row, mine);
    assert.ok(describeFill(row as never).buttons.includes('cancel' as never));
});

test("a running row that lb-bot has settled (verified) takes lb-bot's state", () => {
    const mine = ledgerRow({
        cancellable: true,
        outcome: 'running',
        settled: false,
        state: 'downloading',
    });
    const [row] = withServerState([mine], [request({ state: 'verified', updatedAt: T0 + 30 })]);
    assert.equal(row.outcome, 'done');
    assert.equal(row.settled, true);
});
