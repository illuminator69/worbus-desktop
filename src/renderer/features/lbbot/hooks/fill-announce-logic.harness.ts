import type { LbBotGap } from '/@/shared/types/lbbot-types';

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
    announcementKindFor,
    announcementTargetFor,
    gapAwaitingMatch,
    gapEntryAfterSummary,
    gapFailReason,
    gapSettleOutcome,
    mergeGapSummary,
    sayingFor,
} from './fill-announce-logic.ts';

/**
 * B-026 (Worbus for desktop half): pure-function coverage for the settled-row decision, run
 * the same way as `../index-mirror/mirror-logic.harness.ts` (Node 24 strips
 * TypeScript's erasable syntax natively — no build step, no devDependency):
 *
 *     node --test src/renderer/features/lbbot/hooks/fill-announce-logic.harness.ts
 *
 * (a `MODULE_TYPELESS_PACKAGE_JSON` warning on stderr is expected and
 * harmless — this repo's package.json has no "type" field and none should be
 * added just for this file; it does not affect the exit code.)
 */

test('a real failure (no stall, no needs_match) still reads couldntGet', () => {
    assert.equal(
        announcementKindFor({ isGap: false, outcome: 'failed', state: 'failed' }),
        'couldntGet',
    );
});

test('a stalled gap placement reads needsSorting, not couldntGet', () => {
    // lb-bot only ever sets `stalledPlacement` alongside `state: 'failed'` — it
    // never pairs it with `'picking'` (Worbus for desktop's gap watcher settles a `picking`
    // row as `needsPick`, not `failed`, before `stalledPlacement` would matter).
    assert.equal(
        announcementKindFor({
            isGap: true,
            outcome: 'failed',
            stalledPlacement: true,
            state: 'failed',
        }),
        'needsSorting',
    );
});

test('an album fill in needs_match reads needsSorting, not couldntGet', () => {
    assert.equal(
        announcementKindFor({ isGap: false, outcome: 'failed', state: 'needs_match' }),
        'needsSorting',
    );
});

test('done stays done', () => {
    assert.equal(announcementKindFor({ isGap: false, outcome: 'done' }), 'done');
});

test('cancelled announces nothing here', () => {
    assert.equal(announcementKindFor({ isGap: false, outcome: 'cancelled' }), null);
});

// Walk, 2026-12-24: a gap whose search ended with sources to choose from waited without a word.
test('a gap that waits for a source says so and opens its album', () => {
    assert.equal(announcementKindFor({ isGap: true, outcome: 'needsPick' }), 'needsPick');
    const waits = { isGap: true, outcome: 'needsPick' as const, state: 'picking' };
    assert.deepEqual(announcementTargetFor({ ...waits, albumId: 'al-1' }), {
        albumId: 'al-1',
        kind: 'libraryAlbum',
    });
    // Its album not known yet: the row in Downloads leads on.
    assert.deepEqual(announcementTargetFor(waits), { kind: 'downloads' });
});

test('said once, as the outcome changes', () => {
    const source = readFileSync(new URL('./use-fill-announcements.ts', import.meta.url), 'utf8');
    // The rows as they are at the start (a restart) are what has been said already, and a row whose
    // outcome is the one it had (a poll, a reconnect) says nothing.
    assert.match(source, /seen\.current = snapshot\(\);\s+return useActiveFillsStore\.subscribe/);
    assert.match(source, /if \(previous\.get\(row\.key\) === outcome\) continue;/);
});

test('gaveUp announces nothing here', () => {
    assert.equal(announcementKindFor({ isGap: false, outcome: 'gaveUp' }), null);
});

test('running (mid-flight) announces nothing', () => {
    assert.equal(announcementKindFor({ isGap: false, outcome: 'running' }), null);
});

// --- announcementTargetFor -------------------------------------------------
//
// What the message's button opens. An album fill's `groupId` at `needs_match` is an
// import-recovery record id (`rec<N>`), not a review-group id: lb-bot's
// `#/gaps/<id>` route 404s on it ("Group not found"). Only a gap's `groupId`
// is a real review group.

const target = (row: Partial<Parameters<typeof announcementTargetFor>[0]>) =>
    announcementTargetFor({ isGap: false, outcome: 'failed', state: 'needs_match', ...row });

test('an album fill never gets a #/gaps link, even when it happens to carry a groupId', () => {
    const downloads = { kind: 'server', path: '/#/downloads' };
    assert.deepEqual(target({ groupId: 'rec17' }), downloads);
    assert.deepEqual(target({}), downloads);
});

test('a stalled gap gets #/gaps/<groupId>', () => {
    assert.deepEqual(
        target({ groupId: 'grp-1', isGap: true, stalledPlacement: true, state: 'failed' }),
        { kind: 'server', path: '/#/gaps/grp-1' },
    );
});

test('a gap with no groupId yet gets no link', () => {
    assert.equal(target({ isGap: true }), null);
});

test('a groupId with characters that need escaping is encoded', () => {
    assert.deepEqual(target({ groupId: 'a b/c', isGap: true }), {
        kind: 'server',
        path: '/#/gaps/a%20b%2Fc',
    });
});

test('a finished album opens: the library album, else the album page, else nothing', () => {
    const done = { outcome: 'done' as const, state: 'verified' };
    assert.deepEqual(target({ ...done, albumId: 'al-1', rgid: 'rg-1' }), {
        albumId: 'al-1',
        kind: 'libraryAlbum',
    });
    assert.deepEqual(target({ ...done, albumId: '', rgid: 'rg-1' }), {
        kind: 'albumPage',
        rgid: 'rg-1',
    });
    assert.equal(target({ ...done, albumId: '', rgid: '' }), null);
});

test("couldn't get opens Downloads, and an outcome that says nothing opens nothing", () => {
    assert.deepEqual(target({ state: 'failed' }), { kind: 'downloads' });
    for (const outcome of ['cancelled', 'gaveUp', 'running'] as const) {
        assert.equal(target({ albumId: 'al-1', outcome, rgid: 'rg-1' }), null, outcome);
    }
});

// --- gapAwaitingMatch --------------------------------------------------------
//
// Q-031: `picking` with a `downloaded` track is lb-bot's needs_match bucket
// (files already downloaded, waiting on a manual match lb-bot's own workspace
// does), not "your move" — the shared predicate behind both the settle and the
// gaps box's attention stage.

test('picking with a downloaded track is awaiting a match', () => {
    assert.equal(
        gapAwaitingMatch({
            sourceTask: null,
            status: 'picking',
            tracks: [{ downloadError: '', position: 1, state: 'downloaded', title: 'A' }],
        }),
        true,
    );
});

test('picking with no downloaded track is not awaiting a match (the ordinary picker)', () => {
    assert.equal(
        gapAwaitingMatch({
            sourceTask: null,
            status: 'picking',
            tracks: [{ downloadError: '', position: 1, state: 'picked', title: 'A' }],
        }),
        false,
    );
});

test('a running search is never read as awaiting a match, even with a downloaded track', () => {
    assert.equal(
        gapAwaitingMatch({
            sourceTask: {
                current: '',
                error: '',
                id: 't1',
                label: '',
                status: 'running',
                summary: '',
            },
            status: 'picking',
            tracks: [{ downloadError: '', position: 1, state: 'downloaded', title: 'A' }],
        }),
        false,
    );
    assert.equal(
        gapAwaitingMatch({
            sourceTask: {
                current: '',
                error: '',
                id: 't1',
                label: '',
                status: 'queued',
                summary: '',
            },
            status: 'picking',
            tracks: [{ downloadError: '', position: 1, state: 'downloaded', title: 'A' }],
        }),
        false,
    );
});

test('a non-picking status is never awaiting a match', () => {
    assert.equal(
        gapAwaitingMatch({
            sourceTask: null,
            status: 'failed',
            tracks: [{ downloadError: '', position: 1, state: 'downloaded', title: 'A' }],
        }),
        false,
    );
});

// --- gapSettleOutcome --------------------------------------------------------
//
// Q-031: the settle mapping `applyGapSummary` writes for a gap that just
// stopped being busy.

const settling = (over: Partial<Parameters<typeof gapSettleOutcome>[0]>) =>
    gapSettleOutcome({
        mp3WouldHelp: false,
        noSourceReason: '',
        sourcesTotal: 0,
        sourceTask: null,
        status: 'picking',
        tracks: [{ downloadError: '', position: 1, state: 'missing', title: 'A' }],
        ...over,
    });

test('a picking gap with a downloaded track settles failed/needs_match, not needsPick', () => {
    const tracks = [{ downloadError: '', position: 1, state: 'downloaded' as const, title: 'A' }];
    const settled = { failureKind: '', outcome: 'failed', state: 'needs_match' };
    assert.deepEqual(settling({ tracks }), settled);
    // Also when the search for the rest found nothing: the files on disk come first.
    assert.deepEqual(settling({ noSourceReason: 'nobody', tracks }), settled);
});

test('a picking gap with sources to choose from settles needsPick: your move', () => {
    assert.deepEqual(settling({ sourcesTotal: 3 }), {
        failureKind: '',
        outcome: 'needsPick',
        state: 'picking',
    });
});

// Review, 2026-12-24: "needs you to pick a source" with none to pick.
test('a search that found no source settles failed, with what kept it from one', () => {
    const noSourceReason = '9 peer(s) offered 32 file(s), but none in FLAC, OPUS';
    assert.deepEqual(settling({ noSourceReason }), {
        failureKind: 'no_source',
        outcome: 'failed',
        state: 'picking',
    });
    assert.equal(settling({ mp3WouldHelp: true, noSourceReason }).failureKind, 'format_rejected');
    // lb-bot keeps the list of an earlier search that did find some.
    assert.equal(settling({ noSourceReason, sourcesTotal: 3 }).outcome, 'needsPick');
});

test('a complete gap settles done', () => {
    assert.deepEqual(settling({ status: 'complete', tracks: [] }), {
        failureKind: '',
        outcome: 'done',
        state: 'complete',
    });
});

test('an ordinary failed gap settles failed with its own state, not needs_match', () => {
    assert.deepEqual(settling({ status: 'failed' }), {
        failureKind: '',
        outcome: 'failed',
        state: 'failed',
    });
});

// Review, 2026-12-24: on the album's page nothing was said at all, also with the app in the back.
test('a pick on its own page is said only outside the app', () => {
    assert.deepEqual(sayingFor('needsPick', true), {
        inApp: false,
        notification: 'Pick a source',
    });
    assert.deepEqual(sayingFor('needsPick', false), {
        inApp: true,
        notification: 'Pick a source',
    });
    assert.deepEqual(sayingFor('done', true), {
        inApp: true,
        notification: 'Download finished',
    });
});

// B-044: the gap's "why" sentence — never the token, never a stale detail over
// the current verdict.

test('a no-source verdict wins over a failDetail left over from an older search', () => {
    assert.equal(
        gapFailReason({
            failDetail: 'No usable source: 7 peer(s) offered 17 file(s)',
            noSourceReason: '9 peer(s) offered 32 file(s), but none in FLAC, OPUS',
            stalledPlacement: false,
        }),
        '9 peer(s) offered 32 file(s), but none in FLAC, OPUS',
    );
});

test('a stalled placement reads its own sentence, not a no-source verdict', () => {
    assert.equal(
        gapFailReason({
            failDetail: 'Some tracks downloaded but were never filed',
            noSourceReason: 'older verdict',
            stalledPlacement: true,
        }),
        'Some tracks downloaded but were never filed',
    );
});

test('with no verdict, the detail is still better than nothing', () => {
    assert.equal(
        gapFailReason({ failDetail: 'detail', noSourceReason: '', stalledPlacement: false }),
        'detail',
    );
    assert.equal(
        gapFailReason({ failDetail: '', noSourceReason: '', stalledPlacement: false }),
        '',
    );
});

// B-042: a `/lb/fills` summary (no source rows) must not blank the dialog's list.

const gapWith = (over: Partial<LbBotGap>): LbBotGap =>
    ({
        sources: [],
        sourcesFoundAt: 100,
        sourcesPage: 0,
        sourcesPages: 1,
        sourcesTotal: 0,
        status: 'picking',
        ...over,
    }) as LbBotGap;
const rows = [{ id: 1 }, { id: 2 }] as unknown as LbBotGap['sources'];

test('a summary of the same result set keeps the rows the cache holds', () => {
    const prev = gapWith({ sources: rows, sourcesPages: 2, sourcesTotal: 12 });
    const summary = gapWith({ sourcesTotal: 12, status: 'downloading' });
    const merged = mergeGapSummary(prev, summary);
    assert.equal(merged.sources, rows);
    assert.equal(merged.sourcesPages, 2);
    // Everything else is the summary's: it is the newer read.
    assert.equal(merged.status, 'downloading');
});

test('a new search (new sourcesFoundAt) does not keep the old rows', () => {
    const prev = gapWith({ sources: rows, sourcesTotal: 12 });
    const merged = mergeGapSummary(prev, gapWith({ sourcesFoundAt: 200, sourcesTotal: 9 }));
    assert.equal(merged.sources.length, 0);
});

test('with nothing cached, or a full view in hand, the incoming gap stands', () => {
    const summary = gapWith({ sourcesTotal: 12 });
    assert.equal(mergeGapSummary(undefined, summary), summary);
    const full = gapWith({ sources: rows, sourcesTotal: 12 });
    assert.equal(mergeGapSummary(gapWith({ sources: [] }), full), full);
});

/**
 * B-234: /lb/gap failing while this device's ledger row is open. The app-root watcher writes each
 * /lb/fills summary over the gap's cache entry, which held the box's read clock; the clock read 0
 * again after every summary, so the box's give-up never fired and it kept polling.
 */
test('a summary keeps the box read clock', () => {
    const failing = { data: gapWith({}), error: 'x', failingSince: 1_000, ok: false, status: 502 };
    const after = gapEntryAfterSummary(failing, gapWith({ status: 'downloading' }));
    assert.equal(after.failingSince, 1_000, 'a summary is not an /lb/gap read');
    assert.equal(after.data?.status, 'downloading', 'the summary is still the newer record');
    // While reads answer, the clock stays at 0.
    const answering = { data: gapWith({}), error: '', failingSince: 0, ok: true, status: 200 };
    assert.equal(gapEntryAfterSummary(answering, gapWith({})).failingSince, 0);
    assert.equal(gapEntryAfterSummary(undefined, gapWith({})).failingSince, 0);
});
