import type { LbBotAlbumOverrideRow } from '/@/shared/types/lbbot-types';

import assert from 'node:assert/strict';
import test from 'node:test';

import type { AlbumJobKind, PollAnswer, PollPhase, PollState } from './utils/album-override.ts';

import { createPageBoxes, pageBoxKey } from '../page-box/page-boxes.ts';
import { createPageJobs } from '../page-box/page-jobs.ts';
import {
    EDITIONS_SHOWN,
    editionWords,
    firstRows,
    followJob,
    jobLanding,
    landingToast,
    openMatch,
    orderEditions,
    pasteOpen,
    shownEditions,
} from './album-match-rules.ts';
import {
    APPLY_SPEC,
    decideLeaveAfterJob,
    forgetFinishedJobs,
    REMOVE_SPEC,
    wasFinished,
} from './utils/album-override.ts';

/**
 * Fix album match in the album page: which editions show and in what order, when the paste field is
 * open, and where a finished job's result is said.
 *
 *     node --test src/renderer/features/lbbot/album-match-rules.harness.ts
 */

// --- the editions -----------------------------------------------------------

const rows = (...counts: number[]) =>
    counts.map((trackCount, i) => ({ current: false, releaseMbid: `r${i}`, trackCount }));

test('the_tagged_edition_then_those_with_as_many_tracks_as_files', () => {
    const list = rows(17, 14, 12, 17, 12);
    list[0].current = true;
    assert.deepEqual(
        orderEditions(list, 12).map((r) => [r.releaseMbid, r.trackCount]),
        [
            ['r0', 17],
            ['r2', 12],
            ['r4', 12],
            ['r1', 14],
            ['r3', 17],
        ],
    );
    // Not mutated.
    assert.equal(list[1].releaseMbid, 'r1');
});

test('no_files_known_changes_nothing_but_the_tagged_one_first', () => {
    const list = rows(0, 14, 0);
    list[1].current = true;
    assert.deepEqual(
        orderEditions(list, 0).map((r) => r.releaseMbid),
        ['r1', 'r0', 'r2'],
    );
});

test('five_editions_show_and_a_picked_one_always_does', () => {
    const list = rows(...Array.from({ length: 23 }, () => 12));
    assert.equal(EDITIONS_SHOWN, 5);
    assert.equal(shownEditions(list, false, null).length, 5);
    assert.equal(shownEditions(list, false, 'r2').length, 5);
    const withSixth = shownEditions(list, false, 'r5');
    assert.deepEqual(
        withSixth.map((r) => r.releaseMbid),
        ['r0', 'r1', 'r2', 'r3', 'r4', 'r5'],
    );
    assert.equal(shownEditions(list, false, 'not-listed').length, 5);
    assert.equal(shownEditions(list, true, null).length, 23);
    // The artist candidates use the same rule for the one in force now.
    assert.deepEqual(
        firstRows([1, 2, 3, 4, 5, 6, 7], false, (n) => n === 7),
        [1, 2, 3, 4, 5, 7],
    );
});

test('a_card_names_what_tells_an_edition_apart', () => {
    const edition = {
        country: 'GB',
        disambiguation: '',
        format: 'Vinyl',
        label: '4AD',
        title: 'Bloom',
        trackCount: 12,
        year: '2011',
    };
    // The album's own title is on the page already.
    assert.deepEqual(editionWords(edition, 'Bloom'), {
        more: '4AD',
        name: '2011 · GB · Vinyl · 12 tracks',
    });
    assert.deepEqual(
        editionWords({ ...edition, disambiguation: 'deluxe', title: 'Bloom (more)' }, 'Bloom'),
        { more: 'Bloom (more) · deluxe · 4AD', name: '2011 · GB · Vinyl · 12 tracks' },
    );
    // lb-bot's own label is the format in one word ("Digital", "CD", "Vinyl", "Other"): said once.
    for (const [format, label] of [
        ['Digital Media', 'Digital'],
        ['12" Vinyl', 'Vinyl'],
        ['CD', 'CD'],
        ['', 'Other'],
    ]) {
        assert.equal(editionWords({ ...edition, format, label }, 'Bloom').more, '', format);
    }
    assert.equal(
        editionWords({ ...edition, discCount: 2 }, 'Bloom').name,
        '2011 · GB · Vinyl · 12 tracks · 2 discs',
    );
    // Nothing known but the title.
    assert.deepEqual(
        editionWords(
            { ...edition, country: '', format: '', label: '', trackCount: 0, year: '' },
            'Bloom',
        ),
        { more: 'No further detail', name: 'Bloom' },
    );
    assert.equal(
        editionWords({ ...edition, trackCount: 1 }, 'Bloom').name.endsWith('1 track'),
        true,
    );
});

// --- the paste field --------------------------------------------------------

test('the_paste_field_is_open_when_there_is_nothing_else_to_do (B-611)', () => {
    const base = { asked: false, editions: 3, failed: false, noGroup: false };
    assert.equal(pasteOpen(base), false);
    assert.equal(pasteOpen({ ...base, asked: true }), true);
    assert.equal(pasteOpen({ ...base, editions: null, failed: true }), true);
    assert.equal(pasteOpen({ ...base, editions: null, noGroup: true }), true);
    assert.equal(pasteOpen({ ...base, editions: 0 }), true);
    // Still loading is not "none".
    assert.equal(pasteOpen({ ...base, editions: null }), false);
});

// --- where a finished job lands ---------------------------------------------

const HERE = '/library/albums/a1';

test('the_result_stays_with_the_box_where_the_box_is', () => {
    const land = (over: object) =>
        jobLanding({
            albumId: 'a1',
            boxOpen: true,
            decision: { kind: 'stay' },
            pathname: HERE,
            ...over,
        });
    assert.deepEqual(land({}), { kind: 'box' });
    assert.deepEqual(land({ decision: { id: 'a2', kind: 'album' } }), { kind: 'move', to: 'a2' });
    assert.deepEqual(land({ decision: { id: 'ar1', kind: 'artist' } }), { kind: 'toast' });
    assert.deepEqual(land({ decision: { kind: 'albums' } }), { kind: 'toast' });
    assert.deepEqual(land({ pathname: '/library/artists' }), { kind: 'toast' });
    // A longer id that contains this one is another album.
    assert.deepEqual(land({ pathname: '/library/albums/a11' }), { kind: 'toast' });
});

test('a_closed_box_is_never_the_place_for_a_result', () => {
    for (const decision of [
        { kind: 'stay' },
        { id: 'a2', kind: 'album' },
        { id: 'ar1', kind: 'artist' },
        { kind: 'albums' },
    ] as const) {
        assert.deepEqual(jobLanding({ albumId: 'a1', boxOpen: false, decision, pathname: HERE }), {
            kind: 'toast',
        });
    }
});

const row = (over: Partial<LbBotAlbumOverrideRow> = {}): LbBotAlbumOverrideRow => ({
    album: 'Bloom',
    albumId: 'a2',
    artist: 'Beach House',
    coverUrl: '',
    done: 12,
    failures: [],
    id: 'ov1',
    prevReleaseMbid: 'r0',
    releaseMbid: 'r1',
    rgid: 'rg',
    setAt: 7,
    state: 'applied',
    total: 12,
    ...over,
});
const FAILURE = { reason: 'the file was not there', title: 'Cover image' };
const UNDO = /Undo is in Library Matches\.$/;

test('the_toast_says_what_happened_with_its_tone', () => {
    const say = (kind: 'apply' | 'remove', phase: PollPhase, r: LbBotAlbumOverrideRow | null) =>
        landingToast({ album: 'Bloom', kind, phase, row: r });

    const done = say('apply', 'settled', row());
    assert.equal(done.tone, 'success');
    assert.match(done.text, /^Bloom: lb-bot wrote the tags of 12 files\./);
    assert.match(done.text, UNDO);
    assert.doesNotMatch(done.text, /problem/);

    // lb-bot ends `applied` when only the cover failed: not a clean success.
    const partly = say('apply', 'settled', row({ failures: [FAILURE] }));
    assert.equal(partly.tone, 'warn');
    assert.match(partly.text, /1 problem\./);
    assert.match(partly.text, UNDO);

    const failed = say('apply', 'failed', row({ done: 3, failures: [FAILURE], state: 'failed' }));
    assert.equal(failed.tone, 'error');
    assert.match(failed.text, /did not finish writing the tags \(3 of 12 files written\)/);
    assert.match(failed.text, UNDO);

    const gone = say('apply', 'gone', row());
    assert.equal(gone.tone, 'error');
    assert.match(gone.text, /no longer has this change/);
    assert.doesNotMatch(gone.text, UNDO);

    const quiet = say('apply', 'timeout', row({ state: 'applying' }));
    assert.equal(quiet.tone, 'info');
    assert.match(quiet.text, /still working/);
    assert.doesNotMatch(quiet.text, /wrote the tags/);
    assert.doesNotMatch(quiet.text, UNDO);

    // An undo that ended has nothing left to undo; one that failed does.
    const undone = say('remove', 'settled', null);
    assert.equal(undone.tone, 'success');
    assert.match(undone.text, /put the album back as it was/);
    assert.doesNotMatch(undone.text, UNDO);
    assert.match(say('remove', 'failed', row({ state: 'failed' })).text, UNDO);

    for (const phase of ['settled', 'failed', 'gone', 'timeout'] as const) {
        assert.match(say('apply', phase, row()).text, /^Bloom: /);
    }
});

test('an_album_navidrome_has_not_listed_again_is_said', () => {
    const early = landingToast({
        album: 'Bloom',
        kind: 'apply',
        phase: 'settled',
        row: row({ albumId: '' }),
    });
    assert.match(early.text, /Navidrome has not indexed the retagged album yet\./);
    assert.match(early.text, UNDO);
    assert.doesNotMatch(
        landingToast({ album: 'Bloom', kind: 'apply', phase: 'settled', row: row() }).text,
        /not indexed/,
    );
});

// --- the follower, start to end ----------------------------------------------

/** The stores as the app has them, with a scripted lb-bot and a page the user is on. */
const world = (input: {
    answers: PollAnswer[];
    boxOpen: boolean;
    during?: () => void;
    kind?: 'apply' | 'remove';
    pathname?: string;
    startRow?: LbBotAlbumOverrideRow | null;
}) => {
    forgetFinishedJobs();
    let clock = 0;
    let read = 0;
    let pathname = input.pathname ?? HERE;
    const boxes = createPageBoxes();
    const jobs = createPageJobs<AlbumJobKind, PollState>();
    const key = pageBoxKey('albumMatch', 'a1');
    if (input.boxOpen) boxes.open(key);
    const toasts: { text: string; tone: string }[] = [];
    const log: string[] = [];
    let listsRead = 0;
    const effects = {
        boxes,
        changed: () => void (listsRead += 1),
        jobs,
        leave: (
            ended: PollState,
            beforeLeave: (decision: ReturnType<typeof decideLeaveAfterJob>) => void,
        ) => {
            const decision = decideLeaveAfterJob({
                artistId: 'ar1',
                deadAlbumId: 'a1',
                ended,
                kind: input.kind ?? 'apply',
                pathname,
                startRow: input.startRow ?? null,
            });
            beforeLeave(decision);
            log.push(
                `left:${decision.kind} job@a2:${!!jobs.get('a2')} box@a2:${boxes.isOpen(
                    pageBoxKey('albumMatch', 'a2'),
                )}`,
            );
        },
        now: () => clock,
        pathname: () => pathname,
        read: async () => {
            const answer = input.answers[Math.min(read, input.answers.length - 1)];
            read += 1;
            if (read === 1) input.during?.();
            return answer;
        },
        toast: (said: { text: string; tone: string }) => void toasts.push(said),
        wait: async (ms: number) => void (clock += ms),
    };
    const start = () =>
        followJob(
            {
                album: 'Bloom',
                albumId: 'a1',
                kind: input.kind ?? 'apply',
                rowId: 'ov1',
                seedState: input.kind === 'remove' ? 'removing' : 'applying',
                startRow: input.startRow ?? null,
            },
            effects,
        );
    return {
        boxes,
        goTo: (path: string) => void (pathname = path),
        jobs,
        key,
        get listsRead() {
            return listsRead;
        },
        log,
        start,
        toasts,
    };
};
const running = { ok: true, row: row({ albumId: '', done: 2, state: 'applying' }) } as const;

test('a_new_album_id_takes_the_job_and_the_box_along_before_the_page_is_left', async () => {
    const w = world({ answers: [running, { ok: true, row: row() }], boxOpen: true });
    await w.start();
    assert.deepEqual(w.log, ['left:album job@a2:true box@a2:true']);
    assert.equal(w.jobs.get('a1'), null);
    assert.equal(w.jobs.get('a2')?.ended, true);
    assert.equal(w.jobs.get('a2')?.state?.phase, 'settled');
    assert.equal(w.boxes.isOpen(w.key), false);
    assert.deepEqual(w.toasts, []);
    assert.equal(w.listsRead, 1);
});

test('a_failure_with_the_box_closed_is_said_once_as_an_error', async () => {
    const w = world({
        answers: [running, { ok: true, row: row({ done: 3, state: 'failed' }) }],
        boxOpen: false,
    });
    await w.start();
    assert.equal(w.toasts.length, 1);
    assert.equal(w.toasts[0].tone, 'error');
    // Said, so a box opened later starts from the chooser.
    assert.equal(w.jobs.get('a1'), null);
});

test('a_page_left_mid_job_is_told_once_and_its_box_is_not_open_on_return', async () => {
    let w: null | ReturnType<typeof world> = null;
    w = world({
        answers: [running, { ok: true, row: row() }],
        boxOpen: true,
        during: () => w?.goTo('/library/artists'),
    });
    await w.start();
    assert.equal(w.toasts.length, 1);
    assert.equal(w.toasts[0].tone, 'success');
    assert.equal(w.boxes.isOpen(w.key), false);
    assert.equal(w.jobs.get('a1'), null);
    assert.deepEqual(w.log, ['left:stay job@a2:false box@a2:false']);
});

test('a_failure_on_the_page_stays_in_the_open_box', async () => {
    const w = world({
        answers: [running, { ok: true, row: row({ done: 3, state: 'failed' }) }],
        boxOpen: true,
    });
    await w.start();
    assert.deepEqual(w.toasts, []);
    assert.equal(w.boxes.isOpen(w.key), true);
    assert.equal(w.jobs.get('a1')?.state?.phase, 'failed');
});

test('a_row_already_followed_gets_no_second_runner', async () => {
    const w = world({ answers: [running, { ok: true, row: row() }], boxOpen: false });
    const first = w.start();
    await w.start();
    await first;
    assert.equal(w.toasts.length, 1);
    assert.equal(w.log.length, 1);
});

// --- asking for the box ------------------------------------------------------

test('asking again over a finished result shows the editions, never a running job away (I1)', () => {
    const ask = (ended: boolean) => {
        const boxes = createPageBoxes();
        const jobs = createPageJobs<AlbumJobKind, PollState>();
        const key = pageBoxKey('albumMatch', 'a1');
        boxes.open(key);
        jobs.begin('a1', { ended, kind: 'apply', rowId: 'ov1', state: null });
        const opener = { focus: () => {}, isConnected: true };
        openMatch('a1', opener, { boxes, jobs });
        return { ask: boxes.takeAsk(key), job: jobs.get('a1'), open: boxes.isOpen(key) };
    };
    // The box draws a job while the store holds one, so the editions show only once it is gone.
    assert.deepEqual(ask(true), { ask: 'focus', job: null, open: true });
    const kept = ask(false);
    assert.equal(kept.job?.rowId, 'ov1');
    assert.equal(kept.ask, 'focus');
});

test('one end is told once, also when the row was gone before it was ever read (M1)', async () => {
    const held = row({ state: 'removing' });
    const undo = world({
        answers: [{ code: 'no_override', ok: false, status: 404 }],
        boxOpen: false,
        kind: 'remove',
        startRow: held,
    });
    await undo.start();
    assert.equal(undo.toasts.length, 1);
    // The box asks this before it follows the row it was opened with.
    assert.equal(wasFinished(held, REMOVE_SPEC), true);
    // Another change of the same album is another job.
    assert.equal(wasFinished(row({ setAt: 8, state: 'removing' }), REMOVE_SPEC), false);

    const lost = row({ state: 'applying' });
    const apply = world({
        answers: [{ code: 'no_override', ok: false, status: 404 }],
        boxOpen: false,
        startRow: lost,
    });
    await apply.start();
    assert.match(apply.toasts[0].text, /no longer has this change/);
    assert.equal(wasFinished(lost, APPLY_SPEC), true);
});
