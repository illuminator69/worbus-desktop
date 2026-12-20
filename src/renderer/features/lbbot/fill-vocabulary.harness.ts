import assert from 'node:assert/strict';
import test from 'node:test';

import { describeFill, FAILURE_HEADLINE } from './fill-vocabulary.ts';

/**
 * The shared fill vocabulary (PROTOCOL §15.2):
 *     node --test src/renderer/features/lbbot/fill-vocabulary.harness.ts
 */

const row = (over: Record<string, unknown>) =>
    ({
        album: 'A',
        allFiles: false,
        artist: 'B',
        attempts: 1,
        bytesDone: 0,
        bytesTotal: 0,
        cancellable: false,
        done: 0,
        failed: 0,
        failureKind: '',
        groupId: '',
        isGap: false,
        key: 'rg',
        lastCheckedAt: 0,
        lastError: '',
        lastErrorTicks: 0,
        lastSourcePeer: '',
        leftOut: 0,
        mp3WouldHelp: false,
        otherSourceExcludes: [],
        outcome: 'running',
        percent: 0,
        reason: '',
        releaseMbid: '',
        retryable: true,
        retryAt: 0,
        rgid: 'rg',
        settled: false,
        sortAt: 0,
        speedBps: 0,
        stalledPlacement: false,
        state: 'searching',
        total: 0,
        verifyGaveUp: false,
        ...over,
    }) as Parameters<typeof describeFill>[0];

test('B-574: a fill filed as another album says so, with lb-bot sentence as the detail', () => {
    const reason = 'The folder was filed as "Other Album".';
    const view = describeFill(
        row({
            failureKind: 'filed_elsewhere',
            outcome: 'failed',
            reason,
            settled: true,
            state: 'failed',
        }),
    );
    assert.equal(view.headline, 'Filed as a different album');
    assert.equal(FAILURE_HEADLINE.filed_elsewhere, 'Filed as a different album');
    assert.deepEqual(view.sublines, [reason]);
});

test('B-574: a kind the app has never heard of draws the generic failure line', () => {
    const view = describeFill(
        row({
            failureKind: 'something_new',
            outcome: 'failed',
            reason: 'why',
            settled: true,
            state: 'failed',
        }),
    );
    assert.equal(view.headline, "Couldn't get this one");
    assert.deepEqual(view.sublines, ['why']);
});

test('B-397: a walk-on sentence on a queued or downloading fill shows under the source line', () => {
    const sentence =
        "@peer's folder holds only other versions of this album - queued from @x instead";
    for (const state of ['queued', 'downloading']) {
        const view = describeFill(row({ lastSourcePeer: 'x', reason: sentence, state }));
        assert.ok(view.sublines.includes(sentence), state);
        // the source line stays first
        assert.ok(view.sublines.indexOf(sentence) >= view.sublines.length - 1, state);
    }
});

test('B-397: an in-flight fill with an empty reason shows nothing new', () => {
    assert.deepEqual(describeFill(row({ lastSourcePeer: 'x', state: 'queued' })).sublines, ['@x']);
    assert.deepEqual(describeFill(row({ done: 1, state: 'downloading', total: 3 })).sublines, []);
});

test('B-397 review M-5: a failure sentence left on a re-queued row is not shown as a walk-on', () => {
    // lb-bot clears `reason` and `failureKind` when a fill begins, but a row that went failed ->
    // queued without a begin would carry both; a failure kind marks the sentence as the old failure.
    for (const state of ['queued', 'downloading']) {
        const view = describeFill(
            row({
                failureKind: 'transfer_failed',
                lastSourcePeer: 'x',
                reason: 'The download itself failed',
                state,
            }),
        );
        assert.ok(!view.sublines.includes('The download itself failed'), state);
    }
});
