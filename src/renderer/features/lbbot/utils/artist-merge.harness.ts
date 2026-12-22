import assert from 'node:assert/strict';
import test from 'node:test';

import type { PollAnswer, PollState } from './album-override.ts';

import { createPageJobs } from '../../page-box/page-jobs.ts';
import { canTryAgain, pollStart, pollStep } from './album-override.ts';
import {
    decideMergeLeave,
    defaultKeep,
    describeMergeFailure,
    followMerge,
    MERGE_SPEC,
    mergeableOthers,
    mergeBlockView,
    mergeLandingToast,
    mergeOutcomeSentence,
    planMerge,
    previewSentence,
    siblingGroupFor,
    UNDO_SPEC,
} from './artist-merge.ts';

/**
 * I-023: "Merge into one name" - which group an artist is in, which name is kept
 * by default, the merge and undo polls, and where to go when the spelling that was
 * rewritten was the page being shown.
 *
 *     node --test src/renderer/features/lbbot/utils/artist-merge.harness.ts
 */

const GROUPS = [
    {
        artists: [
            { albums: 7, name: 'Belle & Sebastian', ndArtistId: 'a' },
            { albums: 2, name: 'Belle and Sebastian', ndArtistId: 'b' },
            { albums: 1, name: 'Belle & Sebastian.', ndArtistId: 'c' },
        ],
        mbid: 'mb',
    },
];

test('siblingGroupFor: the group holding the artist; null when unknown, absent or alone', () => {
    assert.equal(siblingGroupFor(GROUPS, 'b')?.mbid, 'mb');
    assert.equal(siblingGroupFor(GROUPS, 'zzz'), null);
    // absent (null) and none ([]) both mean no merge block, but never throw
    assert.equal(siblingGroupFor(null, 'a'), null);
    assert.equal(siblingGroupFor([], 'a'), null);
    assert.equal(siblingGroupFor(GROUPS, ''), null);
});

test('defaultKeep: the spelling with the most albums, first on a tie', () => {
    assert.equal(defaultKeep(GROUPS[0].artists), 'a');
    assert.equal(
        defaultKeep([
            { albums: 3, name: 'x', ndArtistId: 'p' },
            { albums: 3, name: 'y', ndArtistId: 'q' },
        ]),
        'p',
    );
    assert.equal(
        defaultKeep([
            { albums: 1, name: 'x', ndArtistId: 'p' },
            { albums: 5, name: 'y', ndArtistId: 'q' },
        ]),
        'q',
    );
    assert.equal(defaultKeep([]), '');
});

test('planMerge: nd_id is the kept name, from_nd_id the rewritten one', () => {
    assert.deepEqual(planMerge('a', 'b', 'a'), { fromNdId: 'b', ndId: 'a' });
    assert.deepEqual(planMerge('a', 'b', 'b'), { fromNdId: 'a', ndId: 'b' });
    assert.equal(planMerge('a', 'a', 'a'), null);
    assert.equal(planMerge('a', 'b', 'c'), null);
    assert.equal(planMerge('', 'b', 'b'), null);
});

test('previewSentence: N files in M albums, singular aware', () => {
    assert.equal(previewSentence(31, 3), '31 files in 3 albums');
    assert.equal(previewSentence(1, 1), '1 file in 1 album');
});

const row = (state: string, extra: object = {}) => ({
    done: 0,
    failures: [],
    from: { name: 'F' },
    id: 'm',
    into: { name: 'I', ndArtistId: 'i' },
    mbid: 'mb',
    setAt: 1,
    state,
    total: 5,
    ...extra,
});

test('merge poll: merging continues, merged and failed are terminal', () => {
    const start = pollStart(MERGE_SPEC, 0);
    assert.equal(
        pollStep(start, { ok: true, row: row('merging', { done: 2 }) }, 2000).phase,
        'polling',
    );
    assert.equal(pollStep(start, { ok: true, row: row('merged') }, 2000).phase, 'settled');
    assert.equal(pollStep(start, { ok: true, row: row('failed') }, 2000).phase, 'failed');
});

test('merge poll: a failed poll is not an answer; a coded no_merge means the row is gone', () => {
    const start = pollStart(MERGE_SPEC, 0);
    assert.equal(pollStep(start, { code: '', ok: false, status: 0 }, 2000).phase, 'polling');
    assert.equal(pollStep(start, { code: '', ok: false, status: 404 }, 2000).phase, 'polling');
    assert.equal(pollStep(start, { code: 'no_merge', ok: false, status: 404 }, 2000).phase, 'gone');
});

test('undo poll: 404 no_merge is the finish; merged/failed before undoing was seen keeps polling', () => {
    const start = pollStart(UNDO_SPEC, 0);
    assert.equal(
        pollStep(start, { code: 'no_merge', ok: false, status: 404 }, 2000).phase,
        'settled',
    );
    assert.equal(pollStep(start, { ok: true, row: row('merged') }, 2000).phase, 'polling');
    let s = pollStep(start, { ok: true, row: row('undoing') }, 2000);
    s = pollStep(s, { ok: true, row: row('failed') }, 4000);
    assert.equal(s.phase, 'failed');
});

test('both polls give up after three minutes', () => {
    assert.equal(
        pollStep(pollStart(MERGE_SPEC, 0), { ok: true, row: row('merging') }, 180_000).phase,
        'timeout',
    );
    assert.equal(
        pollStep(pollStart(UNDO_SPEC, 0), { ok: true, row: row('undoing') }, 180_000).phase,
        'timeout',
    );
});

test('decideMergeLeave: only off the rewritten artist, to the kept one', () => {
    assert.deepEqual(
        decideMergeLeave({ fromNdId: 'b', intoNdId: 'a', pathname: '/library/album-artists/b' }),
        { id: 'a', kind: 'artist' },
    );
    assert.deepEqual(
        decideMergeLeave({ fromNdId: 'b', intoNdId: 'a', pathname: '/library/album-artists/a' }),
        { kind: 'stay' },
    );
    assert.deepEqual(
        decideMergeLeave({ fromNdId: 'b', intoNdId: 'a', pathname: '/library/album-artists/bb' }),
        { kind: 'stay' },
    );
    assert.deepEqual(
        decideMergeLeave({ fromNdId: 'b', intoNdId: '', pathname: '/library/album-artists/b' }),
        {
            kind: 'stay',
        },
    );
});

test('describeMergeFailure: older, lb-bot own text for coded answers, retry for 502', () => {
    assert.equal(describeMergeFailure({ error: 'x', status: 405 }).kind, 'older');
    assert.equal(describeMergeFailure({ error: 'x', status: 404 }).kind, 'older');
    const different = describeMergeFailure({
        code: 'different_artists',
        error: 'Not the same artist.',
        status: 409,
    });
    assert.equal(different.kind, 'answer');
    assert.equal(different.message, 'Not the same artist.');
    assert.equal(
        describeMergeFailure({ code: 'unknown_artist', error: 'Gone.', status: 404 }).message,
        'Gone.',
    );
    assert.equal(
        describeMergeFailure({ code: 'busy', error: 'Fill running.', status: 409 }).message,
        'Fill running.',
    );
    assert.equal(
        describeMergeFailure({ error: 'MB down.', retryable: true, status: 502 }).kind,
        'retry',
    );
});

test('mergeOutcomeSentence: states only what the row says; problems are counted apart (X9)', () => {
    assert.equal(
        mergeOutcomeSentence('merge', row('merged', { done: 5 })),
        'lb-bot retagged 5 files.',
    );
    assert.equal(
        mergeOutcomeSentence(
            'merge',
            row('merged', {
                done: 5,
                failures: [{ album: 'a', reason: 'r', title: 'Cover image' }],
            }),
        ),
        'lb-bot retagged 5 files.',
    );
    assert.match(mergeOutcomeSentence('merge', row('failed', { done: 1 })), /did not finish/);
    assert.equal(mergeOutcomeSentence('undo', null), 'lb-bot put the previous names back.');
});

// =============================================================================
// Final fix wave
// =============================================================================

const credit = (id: string, albums = 1, collab = true) => ({
    albums,
    collab,
    name: id,
    ndArtistId: id,
});
const plain = (id: string, albums = 1) => ({ albums, collab: false, name: id, ndArtistId: id });

test('X5: a group whose others are all collaboration credits offers no merge', () => {
    const group = { artists: [plain('a', 9), credit('c1'), credit('c2')], mbid: 'mb' };
    assert.deepEqual(mergeableOthers(group, 'a'), []);
    assert.equal(
        mergeBlockView({
            controls: true,
            hasOthers: mergeableOthers(group, 'a').length > 0,
            poll: null,
        }).kind,
        'hidden',
    );
});

test('X5: this artist is itself the credit - nothing to merge it into', () => {
    const group = { artists: [plain('a', 9), credit('c1'), plain('b', 2)], mbid: 'mb' };
    assert.deepEqual(mergeableOthers(group, 'c1'), []);
});

test('X5: a mixed group of three offers only the non-credit spelling', () => {
    const group = { artists: [plain('a', 9), credit('c1'), plain('b', 2)], mbid: 'mb' };
    assert.deepEqual(
        mergeableOthers(group, 'a').map((x) => x.ndArtistId),
        ['b'],
    );
    assert.deepEqual(
        mergeableOthers(group, 'b').map((x) => x.ndArtistId),
        ['a'],
    );
});

test('X5: the field absent reads as not a credit', () => {
    const group = {
        artists: [
            { albums: 5, name: 'a', ndArtistId: 'a' },
            { albums: 2, name: 'b', ndArtistId: 'b' },
        ],
        mbid: 'mb',
    };
    assert.deepEqual(
        mergeableOthers(group as never, 'a').map((x) => x.ndArtistId),
        ['b'],
    );
});

test('X5: no group, or an artist that is not in it, has nothing', () => {
    assert.deepEqual(mergeableOthers(null, 'a'), []);
    assert.deepEqual(mergeableOthers({ artists: [plain('a'), plain('b')], mbid: 'm' }, 'zzz'), []);
});

test('X1: an undo whose row is already failed at the first tick ends failed when seeded', () => {
    const s = pollStep(
        pollStart(UNDO_SPEC, 0, 'undoing'),
        {
            ok: true,
            row: row('failed', { failures: [{ album: 'A', reason: 'moved', title: 'T' }] }),
        },
        2000,
    );
    assert.equal(s.phase, 'failed');
});

test('item 14: collaboration and files_unreachable come through as lb-bot text; both can be tried again', () => {
    const collab = describeMergeFailure({
        code: 'collaboration',
        error: 'These two are a credit and its act.',
        status: 409,
    });
    assert.equal(collab.kind, 'answer');
    assert.equal(collab.message, 'These two are a credit and its act.');
    const unreachable = describeMergeFailure({
        code: 'files_unreachable',
        error: 'lb-bot cannot read 3 of the 12 files.',
        status: 409,
    });
    assert.equal(unreachable.message, 'lb-bot cannot read 3 of the 12 files.');
    assert.equal(canTryAgain(unreachable), true);
    assert.equal(canTryAgain(describeMergeFailure({ error: 'x', status: 405 })), false);
});

test('Minor 2: a hub 503 on a merge route is retryable', () => {
    assert.equal(describeMergeFailure({ error: 'busy', status: 503 }).kind, 'retry');
});

// --- a merge whose panel is not on the screen when it ends ----------------------

const mergeRow = (over: object = {}) => ({
    done: 9,
    failures: [] as { album: string; reason: string; title: string }[],
    from: { name: 'Belle and Sebastian', ndArtistId: 'b' },
    id: 'm1',
    into: { name: 'Belle & Sebastian', ndArtistId: 'a' },
    mbid: 'mb',
    setAt: 7,
    state: 'merged',
    total: 9,
    ...over,
});
const PROBLEM = { album: 'Tigermilk', reason: 'read-only', title: '01' };
const UNDO = /Undo is in Library Matches\.$/;

test('mergeLandingToast: what happened, its problems, where Undo is', () => {
    const done = mergeLandingToast({ kind: 'merge', phase: 'settled', row: mergeRow() });
    assert.equal(done.tone, 'success');
    assert.match(done.text, /^Belle & Sebastian: lb-bot retagged 9 files\./);
    assert.match(done.text, UNDO);

    const partly = mergeLandingToast({
        kind: 'merge',
        phase: 'settled',
        row: mergeRow({ failures: [PROBLEM, PROBLEM] }),
    });
    assert.equal(partly.tone, 'warn');
    assert.match(partly.text, /2 problems\./);

    const failed = mergeLandingToast({
        kind: 'merge',
        phase: 'failed',
        row: mergeRow({ done: 3, state: 'failed' }),
    });
    assert.equal(failed.tone, 'error');
    assert.match(failed.text, /did not finish retagging \(3 of 9 files written\)/);
    assert.match(failed.text, UNDO);

    const gone = mergeLandingToast({ kind: 'merge', phase: 'gone', row: mergeRow() });
    assert.equal(gone.tone, 'error');
    assert.doesNotMatch(gone.text, UNDO);

    const quiet = mergeLandingToast({ kind: 'merge', phase: 'timeout', row: mergeRow() });
    assert.equal(quiet.tone, 'info');
    assert.match(quiet.text, /still working/);
    assert.doesNotMatch(quiet.text, /retagged/);
});

test('mergeLandingToast: an undo that ended has nothing left to undo', () => {
    const undone = mergeLandingToast({ kind: 'undo', phase: 'settled', row: null });
    assert.equal(undone.tone, 'success');
    assert.match(undone.text, /put the previous names back/);
    assert.doesNotMatch(undone.text, UNDO);
    assert.match(mergeLandingToast({ kind: 'undo', phase: 'failed', row: mergeRow() }).text, UNDO);
});

// --- the follower, start to end (M10) -----------------------------------------

type Row = ReturnType<typeof mergeRow>;

/** The store as the app has it, with a scripted lb-bot, a page and a panel that is or is not shown. */
const mergeWorld = (input: {
    answers: PollAnswer<Row>[];
    kind?: 'merge' | 'undo';
    onScreen: boolean;
    pathname?: string;
}) => {
    let clock = 0;
    let read = 0;
    const jobs = createPageJobs<'merge' | 'undo', PollState<Row>>();
    const log: string[] = [];
    const toasts: { text: string; tone: string }[] = [];
    const kind = input.kind ?? 'merge';
    const start = () =>
        followMerge(
            {
                kind,
                ndId: 'b',
                plan: kind === 'merge' ? { fromNdId: 'b', ndId: 'a' } : null,
                rowId: 'm1',
                seedState: kind === 'merge' ? 'merging' : 'undoing',
            },
            {
                changed: () => void log.push('changed'),
                jobs,
                leave: (id) => void log.push(`left:${id} job:${!!jobs.get('b')}`),
                now: () => clock,
                onScreen: () => input.onScreen,
                pathname: () => input.pathname ?? '/library/album-artists/z',
                read: async () => input.answers[Math.min(read++, input.answers.length - 1)],
                toast: (said) => {
                    log.push('toast');
                    toasts.push(said);
                },
                wait: async (ms) => void (clock += ms),
            },
        );
    return { jobs, log, start, toasts };
};
const merging = { ok: true, row: mergeRow({ done: 2, state: 'merging' }) } as const;
const merged = { ok: true, row: mergeRow() } as const;

test('followMerge: an end its panel shows is said there, not in a toast', async () => {
    const w = mergeWorld({ answers: [merging, merged], onScreen: true });
    await w.start();
    assert.deepEqual(w.log, ['changed']);
    assert.equal(w.jobs.get('b')?.ended, true);
    assert.equal(w.jobs.get('b')?.state?.phase, 'settled');
});

test('followMerge: an end no panel shows is one toast, and the next panel starts from the form', async () => {
    const w = mergeWorld({ answers: [merging, merged], onScreen: false });
    await w.start();
    assert.deepEqual(w.log, ['changed', 'toast']);
    assert.equal(w.toasts[0].tone, 'success');
    assert.equal(w.jobs.get('b'), null);
});

test('followMerge: off the rewritten spelling it goes to the kept artist, told once, also with the panel shown', async () => {
    const w = mergeWorld({
        answers: [merging, merged],
        onScreen: true,
        pathname: '/library/album-artists/b/discography',
    });
    await w.start();
    // Told and forgotten before the page is left: that page takes its panel with it.
    assert.deepEqual(w.log, ['changed', 'toast', 'left:a job:false']);
});

test('followMerge: a failure moves nobody and is an error', async () => {
    const failed = { ok: true, row: mergeRow({ done: 3, state: 'failed' }) } as const;
    const w = mergeWorld({
        answers: [merging, failed],
        onScreen: false,
        pathname: '/library/album-artists/b',
    });
    await w.start();
    assert.deepEqual(w.log, ['changed', 'toast']);
    assert.equal(w.toasts[0].tone, 'error');
});

test('followMerge: an undo moves nobody, and one row has one follower', async () => {
    const w = mergeWorld({
        answers: [{ code: 'no_merge', ok: false, status: 404 }],
        kind: 'undo',
        onScreen: false,
        pathname: '/library/album-artists/b',
    });
    const first = w.start();
    await w.start();
    await first;
    assert.deepEqual(w.log, ['changed', 'toast']);
    assert.match(w.toasts[0].text, /put the previous names back/);
});
