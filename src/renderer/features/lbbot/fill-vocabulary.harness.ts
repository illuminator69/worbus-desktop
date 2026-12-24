import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { describeFill, FAILURE_HEADLINE, offeredButtons } from './fill-vocabulary.ts';

/**
 * The shared fill vocabulary (PROTOCOL §15.2):
 *     node --test src/renderer/features/lbbot/fill-vocabulary.harness.ts
 */

const row = (over: Record<string, unknown>) =>
    ({
        album: 'A',
        albumId: '',
        allFiles: false,
        artist: 'B',
        attempts: 1,
        bytesDone: 0,
        bytesTotal: 0,
        cancellable: false,
        done: 0,
        failed: 0,
        failureKind: '',
        forceable: false,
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
        overruleNames: false,
        percent: 0,
        reason: '',
        refusal: '',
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

// Review, 2026-12-24: such a row waited for a pick there was nothing to make.
test('a gap nobody shares says so and can be searched again', () => {
    const gap = (over: Record<string, unknown>) =>
        describeFill(
            row({
                albumId: 'al',
                isGap: true,
                outcome: 'failed',
                reason: REASON,
                rgid: '',
                settled: true,
                state: 'picking',
                ...over,
            }),
        );
    const none = gap({ failureKind: 'no_source' });
    assert.equal(none.headline, 'Nobody is sharing this one');
    assert.deepEqual(none.sublines, [REASON]);
    assert.deepEqual(none.buttons, ['retry', 'dismiss']);
    // The wishlist is for a release, and "needs fixing on the server page" is not so.
    assert.equal(none.explain, '');

    const mp3 = gap({ failureKind: 'format_rejected', mp3WouldHelp: true });
    assert.equal(mp3.headline, 'No copy in an allowed format');
    assert.deepEqual(mp3.buttons, ['allowMp3', 'retry', 'dismiss']);
});

// ---- B-650 / S-161: a fill refused on names (contract C-8) ----------------------------------

const REASON = 'The folder you picked holds other versions of the tracks.';
const refused = (over: Record<string, unknown> = {}) =>
    row({
        failureKind: 'no_source',
        otherSourceExcludes: ['bob'],
        outcome: 'failed',
        reason: REASON,
        refusal: 'other_versions',
        retryable: true,
        settled: true,
        state: 'failed',
        ...over,
    });

test('C-8: a refusal on names has its own headline, lb-bot reason, no wishlist line', () => {
    const view = describeFill(refused({ forceable: true }));
    assert.equal(view.headline, "This source's files are named as other versions");
    assert.deepEqual(view.sublines, [REASON]);
    assert.equal(view.buttons.includes('wishlist'), false);
    assert.doesNotMatch(view.explain, /wishlist/i);
    assert.equal(view.buttons.includes('tryAnother'), true, 'Try another source as today');
    assert.equal(view.buttons.includes('downloadAnyway'), true);
});

test('C-8: Download it anyway only when forceable is true', () => {
    for (const forceable of [false, undefined]) {
        const view = describeFill(refused({ forceable }));
        assert.equal(view.headline, "This source's files are named as other versions");
        assert.equal(view.buttons.includes('downloadAnyway'), false);
        assert.equal(view.buttons.includes('wishlist'), false);
    }
});

test('C-8: an empty refusal is the ordinary no_source card (and a forceable alone offers nothing)', () => {
    const view = describeFill(refused({ forceable: true, refusal: '' }));
    assert.equal(view.headline, 'Nobody is sharing this one');
    assert.equal(view.buttons.includes('wishlist'), true);
    assert.equal(view.buttons.includes('downloadAnyway'), false);
});

test('C-8: a running fill never offers it, whatever it was refused for before', () => {
    const view = describeFill(
        refused({ forceable: true, outcome: 'running', settled: false, state: 'searching' }),
    );
    assert.equal(view.buttons.includes('downloadAnyway'), false);
});

test('admin only: with downloading not offered (a non-admin) the button goes', () => {
    const { buttons } = describeFill(refused({ forceable: true }));
    assert.equal(offeredButtons(buttons, true, true).includes('downloadAnyway'), true);
    assert.equal(offeredButtons(buttons, false, true).includes('downloadAnyway'), false);
    assert.equal(offeredButtons(buttons, false, true).includes('retry'), false);
    assert.equal(offeredButtons(buttons, false, true).includes('dismiss'), true);
});

test('C-8: overruleNames says "Filed under their own titles." where leftOut is said', () => {
    const downloading = describeFill(
        row({
            done: 2,
            lastSourcePeer: 'bob',
            overruleNames: true,
            state: 'downloading',
            total: 6,
        }),
    );
    assert.deepEqual(downloading.sublines, ['@bob · Filed under their own titles.']);
    const done = describeFill(row({ outcome: 'done', overruleNames: true, settled: true }));
    assert.deepEqual(done.sublines, ['Filed under their own titles.']);
    const plain = describeFill(row({ outcome: 'done', settled: true }));
    assert.deepEqual(plain.sublines, []);
});

test('C-8: "Filed under their own titles." is never said on a failed row', () => {
    // S-4's lesson: a forced fill that failed filed nothing. Said only while fetching or once filed.
    const failed = [
        refused({ forceable: true, overruleNames: true }),
        row({
            attempts: 2,
            failureKind: 'no_source',
            outcome: 'failed',
            overruleNames: true,
            reason: 'Nobody had it.',
            settled: true,
        }),
        row({ outcome: 'failed', overruleNames: true, settled: true }),
        row({
            outcome: 'failed',
            overruleNames: true,
            reason: 'lb-bot could not file it.',
            settled: true,
            state: 'needs_match',
        }),
    ];
    for (const failedRow of failed) {
        const view = describeFill(failedRow);
        const said = [view.headline, view.explain ?? '', ...view.sublines].join(' | ');
        assert.equal(said.includes('Filed under their own titles.'), false, said);
    }
});

// 2026-12-23: a gap row knows the library album it belongs to, so it can open it.
const gap = (over: Record<string, unknown>) =>
    row({ groupId: 'g', isGap: true, key: 'g', rgid: '', settled: true, ...over });

test('a gap waiting on a pick opens its album, and says where to go only when it cannot', () => {
    const known = describeFill(gap({ albumId: 'al', outcome: 'needsPick', state: 'picking' }));
    assert.deepEqual(known.buttons, ['openAlbum', 'dismiss']);
    assert.equal(known.headline, 'Waiting for you to pick a source');
    assert.equal(known.explain, '');
    const unknown = describeFill(gap({ outcome: 'needsPick', state: 'picking' }));
    assert.deepEqual(unknown.buttons, ['dismiss']);
    assert.equal(unknown.headline, 'Waiting for you to pick a source');
    assert.equal(unknown.explain, 'Open the album to pick a source.');
});

test('a gap that ended opens its album when it is known', () => {
    for (const outcome of ['done', 'cancelled', 'gaveUp']) {
        assert.deepEqual(
            describeFill(gap({ albumId: 'al', outcome })).buttons,
            ['openAlbum', 'dismiss'],
            outcome,
        );
        assert.deepEqual(describeFill(gap({ outcome })).buttons, ['dismiss'], outcome);
    }
});

test('a download that needs sorting out opens the server page, when it can be reached', () => {
    const settled = { outcome: 'failed', reason: 'why', settled: true };
    for (const sorting of [
        row({ ...settled, state: 'needs_match' }),
        gap({ ...settled, stalledPlacement: true, state: 'failed' }),
    ]) {
        const near = describeFill(sorting);
        assert.deepEqual(near.buttons, ['openServerPage', 'dismiss']);
        assert.equal(near.explain, '');
        const away = describeFill(sorting, 0, true, false);
        assert.deepEqual(offeredButtons(away.buttons, true, false), ['dismiss']);
        assert.equal(
            away.explain,
            'Open the server page on your home network to sort it out.',
            'why there is no button',
        );
        // Reading is all it does: downloading off does not take it.
        assert.ok(offeredButtons(near.buttons, false, true).includes('openServerPage'));
    }
});

// House style: no em dash in what the Downloads and Mixes pages say (walk, 2026-12-24).
test('noEmDashInTheDownloadsAndMixesTexts', () => {
    for (const file of [
        './fill-vocabulary.ts',
        './routes/lbbot-downloads-route.tsx',
        './components/acquire-button.tsx',
        '../discover/components/mixes-row.tsx',
        '../mixes/routes/mixes-route.tsx',
        '../mixes/components/new-mix-box.tsx',
        '../mixes/components/mix-form.tsx',
        '../mixes/components/built-songs.tsx',
    ]) {
        const code = readFileSync(new URL(file, import.meta.url), 'utf8')
            .replace(/\/\*[\s\S]*?\*\//g, '')
            .replace(/^\s*\/\/.*$/gm, '')
            .replace(/\s\/\/ .*$/gm, '');
        assert.doesNotMatch(code, /—/, file);
    }
});
