import type { LbBotMergeRow, LbBotSiblingGroup } from '/@/shared/types/lbbot-types';

import type { createPageJobs } from '../../page-box/page-jobs.ts';
import type { LandingToast, PollAnswer, PollPhase, PollSpec, PollState } from './album-override.ts';

import { landingSentence, runJob } from './album-override.ts';

/**
 * I-023 "Merge into one name": the logic that has no React in it. Worbus for Android mirrors it
 * by hand (PROTOCOL §15.5).
 */

type Sibling = LbBotSiblingGroup['artists'][number];

/** The group holding this artist, if lb-bot sent groups at all. null = no merge block. */
export const siblingGroupFor = (
    siblings: LbBotSiblingGroup[] | null | undefined,
    ndId: string,
): LbBotSiblingGroup | null =>
    ndId
        ? (siblings?.find((group) => group.artists.some((a) => a.ndArtistId === ndId)) ?? null)
        : null;

/**
 * The spellings this artist can be merged with (X5): the group's other entries that
 * are not collaboration credits. Empty when this artist's own entry is a credit
 * ("A & B" is not a spelling of A) or when only credits remain - then the block is
 * hidden. `collab` absent reads as false.
 */
export const mergeableOthers = (group: LbBotSiblingGroup | null, ndId: string): Sibling[] => {
    const self = group?.artists.find((a) => a.ndArtistId === ndId);
    if (!group || !self || self.collab === true) return [];
    return group.artists.filter((a) => a.ndArtistId !== ndId && a.collab !== true);
};

/** The name to keep unless the user says otherwise: the spelling with the most albums, first on a tie. */
export const defaultKeep = (artists: readonly Sibling[]): string => {
    let best: Sibling | undefined;
    for (const artist of artists) {
        if (!best || artist.albums > best.albums) best = artist;
    }
    return best?.ndArtistId ?? '';
};

/** `nd_id` is the entry whose name is kept; `from_nd_id` the spelling that is rewritten. */
export const planMerge = (
    thisId: string,
    otherId: string,
    keepId: string,
): null | { fromNdId: string; ndId: string } => {
    if (!thisId || !otherId || thisId === otherId) return null;
    if (keepId === thisId) return { fromNdId: otherId, ndId: thisId };
    if (keepId === otherId) return { fromNdId: thisId, ndId: otherId };
    return null;
};

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

export const previewSentence = (files: number, albums: number): string =>
    `${plural(files, 'file', 'files')} in ${plural(albums, 'album', 'albums')}`;

/** Merge: `merging` -> `merged` | `failed`. */
export const MERGE_SPEC: PollSpec = {
    active: ['merging'],
    failed: ['failed'],
    failedNeedsActive: false,
    goneCode: 'no_merge',
    goneIsDone: false,
    settled: ['merged'],
};

/** Undo: `undoing`, then the row is deleted - 404 `no_merge` is the finish. */
export const UNDO_SPEC: PollSpec = {
    active: ['undoing'],
    failed: ['merged', 'failed'],
    failedNeedsActive: true,
    goneCode: 'no_merge',
    goneIsDone: true,
    settled: [],
};

/**
 * After a merge the rewritten spelling's Navidrome id is dead. Only when the user
 * is on that artist's own page does the app move, to the kept artist.
 */
export const decideMergeLeave = (input: {
    fromNdId: string;
    intoNdId: string;
    pathname: string;
}): { id: string; kind: 'artist' } | { kind: 'stay' } =>
    input.fromNdId && input.intoNdId && input.pathname.split('/').includes(input.fromNdId)
        ? { id: input.intoNdId, kind: 'artist' }
        : { kind: 'stay' };

export interface MergeFailure {
    code: string;
    kind: 'answer' | 'older' | 'retry';
    message: string;
    status: number;
}

/** Older = 405 or a code-less 404; everything else relays lb-bot's `error` (`different_artists`,
 *  `unknown_artist`, `busy`, `in_progress`, 400s). */
export const describeMergeFailure = (result: {
    code?: string;
    error?: string;
    retryable?: boolean;
    status: number;
}): MergeFailure => {
    const base = { code: result.code ?? '', status: result.status };
    const text = (result.error ?? '').trim();
    if (result.status === 405 || (result.status === 404 && !result.code)) {
        return {
            ...base,
            kind: 'older',
            message: 'Your Worbus Server needs an update to merge artist names.',
        };
    }
    if (
        result.status === 0 ||
        result.status === 502 ||
        result.status === 503 ||
        result.status === 504
    ) {
        return {
            ...base,
            kind: 'retry',
            message: text || "Your Worbus Server didn't answer. Nothing was changed.",
        };
    }
    return { ...base, kind: 'answer', message: text || 'Your Worbus Server refused that.' };
};

export const mergeOutcomeSentence = (
    kind: 'merge' | 'undo',
    row: null | Pick<LbBotMergeRow, 'done' | 'failures' | 'state' | 'total'>,
): string => {
    if (kind === 'undo') {
        return row && (row.state === 'failed' || row.state === 'merged')
            ? 'Not all the previous names could be put back.'
            : 'The previous names are back.';
    }
    if (!row) return 'The files are retagged.';
    if (row.state === 'failed') {
        return `Retagging didn't finish (${row.done} of ${plural(row.total, 'file', 'files')} written).`;
    }
    return `Retagged ${plural(row.done, 'file', 'files')}.`;
};

/** The end of a merge whose panel is not on the screen (elsewhere, closed, or gone to the kept
 *  artist's page), as the album's `landingToast` says an apply's. */
export const mergeLandingToast = (input: {
    kind: 'merge' | 'undo';
    phase: PollPhase;
    row: LbBotMergeRow | null;
}): LandingToast =>
    landingSentence({
        gone: 'Your Worbus Server no longer has this merge.',
        name: input.row?.into.name || 'The artist',
        outcome: mergeOutcomeSentence(input.kind, input.row),
        phase: input.phase,
        problems: input.row?.failures.length ?? 0,
        undoable: input.phase === 'failed' || input.kind === 'merge',
    });

export interface MergeEffects {
    /** The override and merge lists are out of date. */
    changed: () => void;
    jobs: ReturnType<typeof createPageJobs<MergeJobKind, PollState<LbBotMergeRow>>>;
    /** Goes to the kept artist's page. */
    leave: (artistId: string) => void;
    now: () => number;
    /** Whether a panel of this artist shows the merge right now. */
    onScreen: (ndId: string) => boolean;
    pathname: () => string;
    read: (rowId: string) => Promise<PollAnswer<LbBotMergeRow>>;
    toast: (said: LandingToast) => void;
    wait: (ms: number) => Promise<void>;
}

export type MergeJobKind = 'merge' | 'undo';

/**
 * Follow a merge or its undo to its end, whether or not the panel that started it is still there.
 * The rewritten spelling's id is dead once a merge lands: if that is the page being shown, the app
 * moves to the kept artist. An end no panel shows is a toast. Its effects are arguments, so the
 * harness runs the order itself.
 */
export const followMerge = async (
    job: {
        kind: MergeJobKind;
        ndId: string;
        /** The merge as asked for; an undo moves nobody. */
        plan: null | { fromNdId: string; ndId: string };
        rowId: string;
        seedState: string;
    },
    effects: MergeEffects,
): Promise<void> => {
    const { kind, ndId, plan, rowId } = job;
    const { jobs } = effects;
    if (!jobs.begin(ndId, { ended: false, kind, rowId, state: null })) return;
    await runJob<LbBotMergeRow>({
        id: rowId,
        isCurrent: () => true,
        now: effects.now,
        onEnd: (ended) => {
            effects.changed();
            const leave =
                plan && ended.phase === 'settled'
                    ? decideMergeLeave({
                          fromNdId: plan.fromNdId,
                          intoNdId: plan.ndId,
                          pathname: effects.pathname(),
                      })
                    : null;
            const leaves = leave?.kind === 'artist';
            if (leaves || !effects.onScreen(ndId)) {
                if (jobs.get(ndId)?.rowId === rowId) jobs.clear(ndId);
                effects.toast(mergeLandingToast({ kind, phase: ended.phase, row: ended.row }));
            }
            if (leaves) effects.leave(leave.id);
        },
        onState: (state) => jobs.update(rowId, state, state.phase !== 'polling'),
        read: effects.read,
        seedState: job.seedState,
        spec: kind === 'undo' ? UNDO_SPEC : MERGE_SPEC,
        wait: effects.wait,
    });
};

export type MergeBlockView =
    | { from: string; into: string; kind: 'job' }
    | { kind: 'form' }
    | { kind: 'hidden' };

/**
 * What the merge block shows. A job in flight or finished stays on screen for as
 * long as the match is open - once Navidrome re-indexes a merge lb-bot drops the
 * now-same-name group from `siblings`, and the result, its failures and Undo must
 * not vanish with it - so its names come from the poll's row, never from `siblings`.
 * Otherwise the form, when the hub advertises merging (`controls`) and the artist's
 * group has another spelling (`hasOthers`).
 */
export const mergeBlockView = (input: {
    controls: boolean;
    hasOthers: boolean;
    poll: null | { kind: 'merge' | 'undo'; row: null | Pick<LbBotMergeRow, 'from' | 'into'> };
}): MergeBlockView => {
    if (input.poll) {
        return {
            from: input.poll.row?.from.name ?? '',
            into: input.poll.row?.into.name ?? '',
            kind: 'job',
        };
    }
    return input.controls && input.hasOthers ? { kind: 'form' } : { kind: 'hidden' };
};
