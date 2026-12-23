import type { LbBotAlbumOverrideRow } from '/@/shared/types/lbbot-types';

import type { createPageBoxes, PageBoxOpener } from '../page-box/page-boxes.ts';
import type { createPageJobs } from '../page-box/page-jobs.ts';
import type {
    AlbumJobKind,
    LandingToast,
    LeaveDecision,
    PollAnswer,
    PollPhase,
    PollState,
} from './utils/album-override.ts';

import { pageBoxKey } from '../page-box/page-boxes.ts';
import {
    APPLY_SPEC,
    landingNote,
    landingSentence,
    outcomeSentence,
    REMOVE_SPEC,
    runJob,
} from './utils/album-override.ts';

/**
 * Fix match as a box in the album page: which editions show and in what order, when the paste
 * field is open, and where the end of a job is said. What lb-bot's answers mean is
 * `album-override.ts`'s, as before. Pure, so `album-match-rules.harness.ts` runs it.
 */

// ---------------------------------------------------------------------------
// The editions
// ---------------------------------------------------------------------------

/** How many editions (and artist candidates) show before "Show all". */
export const EDITIONS_SHOWN = 5;

/** The release the album is tagged as, then those with as many tracks as it has files, then the rest. */
export const orderEditions = <T extends { current: boolean; trackCount: number }>(
    rows: T[],
    files: number,
): T[] => {
    const place = (row: T): number =>
        row.current ? 0 : files > 0 && row.trackCount === files ? 1 : 2;
    return [...rows].sort((a, b) => place(a) - place(b));
};

/** The first few rows, and any other that `keep` names; every one once `all` is asked for. */
export const firstRows = <T>(rows: T[], all: boolean, keep: (row: T) => boolean): T[] =>
    all ? rows : rows.filter((row, index) => index < EDITIONS_SHOWN || keep(row));

export const shownEditions = <T extends { releaseMbid: string }>(
    rows: T[],
    all: boolean,
    picked: null | string,
): T[] => firstRows(rows, all, (row) => row.releaseMbid === picked);

/** An edition's card: what tells it from the others, the title only where it is not the album's. */
export const editionWords = (
    edition: {
        country: string;
        disambiguation: string;
        discCount?: number;
        format: string;
        label: string;
        title: string;
        trackCount: number;
        year: string;
    },
    album: string,
): { more: string; name: string } => {
    const detail = [
        edition.year,
        edition.country,
        edition.format,
        edition.trackCount > 0
            ? `${edition.trackCount} ${edition.trackCount === 1 ? 'track' : 'tracks'}`
            : '',
        (edition.discCount ?? 0) > 1 ? `${edition.discCount} discs` : '',
    ]
        .filter(Boolean)
        .join(' · ');
    // lb-bot's label is the format in one word ("Vinyl" for 12" Vinyl), or "Other".
    const label =
        edition.label === 'Other' ||
        edition.format.toLowerCase().includes(edition.label.toLowerCase())
            ? ''
            : edition.label;
    const more = [
        detail && edition.title !== album ? edition.title : '',
        edition.disambiguation,
        label,
    ]
        .filter(Boolean)
        .join(' · ');
    return { more: more || (detail ? '' : 'No further detail'), name: detail || edition.title };
};

/**
 * Whether the paste field is open rather than behind its link: asked for, or the only way on (the
 * lookup failed, lb-bot knows no release group, MusicBrainz lists no edition; B-611). `editions` null
 * is "not read yet".
 */
export const pasteOpen = (input: {
    asked: boolean;
    editions: null | number;
    failed: boolean;
    noGroup: boolean;
}): boolean => input.asked || input.failed || input.noGroup || input.editions === 0;

// ---------------------------------------------------------------------------
// Where a job's end is said
// ---------------------------------------------------------------------------

export type JobLanding = { kind: 'box' } | { kind: 'move'; to: string } | { kind: 'toast' };

/**
 * In the open box, when that is what the user is looking at; along with the box to the album's new
 * id; else a toast. A closed box is never the place, whatever page is shown.
 */
export const jobLanding = (input: {
    albumId: string;
    boxOpen: boolean;
    decision: LeaveDecision;
    pathname: string;
}): JobLanding => {
    if (!input.boxOpen) return { kind: 'toast' };
    if (input.decision.kind === 'album') return { kind: 'move', to: input.decision.id };
    if (input.decision.kind === 'stay' && input.pathname.split('/').includes(input.albumId)) {
        return { kind: 'box' };
    }
    return { kind: 'toast' };
};

/** The end of a job whose box is not on the screen: never a failure told as a success. */
export const landingToast = (input: {
    album: string;
    kind: AlbumJobKind;
    phase: PollPhase;
    row: LbBotAlbumOverrideRow | null;
}): LandingToast =>
    landingSentence({
        gone: 'Your Worbus Server no longer has this change.',
        name: input.album || 'The album',
        note: input.phase === 'settled' ? landingNote(input.kind, input.row?.albumId ?? '') : null,
        outcome: outcomeSentence(input.kind, input.row),
        phase: input.phase,
        problems: input.row?.failures.length ?? 0,
        undoable: input.phase === 'failed' || input.kind === 'apply',
    });

// ---------------------------------------------------------------------------
// Following a job
// ---------------------------------------------------------------------------

export interface FollowEffects {
    boxes: Pick<ReturnType<typeof createPageBoxes>, 'close' | 'isOpen' | 'move'>;
    /** The override lists are out of date. */
    changed: () => void;
    jobs: AlbumJobs;
    /** Leaves a page the job left dead; tells `beforeLeave` where to, before it goes. */
    leave: (ended: PollState, beforeLeave: (decision: LeaveDecision) => void) => void;
    now: () => number;
    pathname: () => string;
    read: (rowId: string) => Promise<PollAnswer>;
    toast: (said: LandingToast) => void;
    wait: (ms: number) => Promise<void>;
}

/** What the album's box is about: which release it is, or its cover alone. */
export type MatchView = 'cover' | 'match';

type AlbumJobs = ReturnType<typeof createPageJobs<AlbumJobKind, PollState>>;

/**
 * Ask for the box. A finished result still in it goes, so asking again shows the editions; a job
 * still running stays, and the box shows its progress.
 */
export const openMatch = (
    albumId: string,
    opener: null | PageBoxOpener,
    { boxes, jobs }: { boxes: Pick<ReturnType<typeof createPageBoxes>, 'open'>; jobs: AlbumJobs },
    view: MatchView = 'match',
): void => {
    if (jobs.get(albumId)?.ended) jobs.clear(albumId);
    boxes.open(pageBoxKey('albumMatch', albumId), opener, view);
};

/**
 * One apply or undo, from lb-bot's 200 to its end, whoever is still on the page by then: the box
 * goes with the album to its new id before the page is left, and an end nobody is looking at is a
 * toast. Its effects are arguments, so the harness runs the order itself.
 */
export const followJob = async (
    job: {
        album: string;
        albumId: string;
        kind: AlbumJobKind;
        rowId: string;
        seedState: string;
        startRow: LbBotAlbumOverrideRow | null;
    },
    effects: FollowEffects,
): Promise<void> => {
    const { albumId, kind, rowId } = job;
    const { boxes, jobs } = effects;
    if (!jobs.begin(albumId, { ended: false, kind, rowId, state: null })) return;
    await runJob<LbBotAlbumOverrideRow>({
        id: rowId,
        isCurrent: () => true,
        now: effects.now,
        onEnd: (ended) => {
            effects.changed();
            effects.leave(ended, (decision) => {
                const box = pageBoxKey('albumMatch', albumId);
                const landing = jobLanding({
                    albumId,
                    boxOpen: boxes.isOpen(box),
                    decision,
                    pathname: effects.pathname(),
                });
                if (landing.kind === 'box') return;
                // Only this job: another change of the album may have taken its place.
                const mine = jobs.get(albumId)?.rowId === rowId;
                if (landing.kind === 'move') {
                    if (mine) jobs.move(albumId, landing.to);
                    boxes.move(box, pageBoxKey('albumMatch', landing.to));
                    return;
                }
                if (mine) jobs.clear(albumId);
                boxes.close(box, false);
                effects.toast(
                    landingToast({ album: job.album, kind, phase: ended.phase, row: ended.row }),
                );
            });
        },
        onState: (state) => jobs.update(rowId, state, state.phase !== 'polling'),
        read: effects.read,
        seedState: job.seedState,
        spec: kind === 'apply' ? APPLY_SPEC : REMOVE_SPEC,
        startRow: job.startRow,
        wait: effects.wait,
    });
};
