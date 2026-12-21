import { generatePath } from 'react-router';

import {
    overridesChanged,
    toastLanding,
    waitFor,
} from '/@/renderer/features/lbbot/hooks/follow-album-job';
import { readMergeRow } from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { type PollState, runJob } from '/@/renderer/features/lbbot/utils/album-override';
import {
    decideMergeLeave,
    MERGE_SPEC,
    mergeLandingToast,
    UNDO_SPEC,
} from '/@/renderer/features/lbbot/utils/artist-merge';
import { currentRoutePath, leaveTo } from '/@/renderer/features/lbbot/utils/leave-page';
import { createPageJobs } from '/@/renderer/features/page-box/page-jobs';
import { AppRoute } from '/@/renderer/router/routes';
import { LbBotMergeRow } from '/@/shared/types/lbbot-types';

type MergeJobKind = 'merge' | 'undo';

/** The artist merges this app follows, by the artist (Navidrome id) each was started from. */
export const mergeJobs = createPageJobs<MergeJobKind, PollState<LbBotMergeRow>>();

/** The merge blocks drawn now, by artist: on the discography page, or in a Library Matches row. */
const blocks = new Map<string, Set<HTMLElement>>();

/**
 * A merge block is on the screen until the returned function is called. A result it showed goes with
 * it, so the match opened again starts from the form.
 */
export const showMergeBlock = (ndId: string, element: HTMLElement): (() => void) => {
    const shown = blocks.get(ndId) ?? new Set<HTMLElement>();
    blocks.set(ndId, shown.add(element));
    return () => {
        shown.delete(element);
        if (shown.size === 0 && mergeJobs.get(ndId)?.ended) mergeJobs.clear(ndId);
    };
};

/** Not one in a fold that is closing: `Fold` makes what it hides inert at once. */
const blockOnScreen = (ndId: string): boolean =>
    [...(blocks.get(ndId) ?? [])].some((element) => !element.closest('[inert]'));

/**
 * Follow a merge or its undo to its end, whether or not the panel that started it is still there.
 * The rewritten spelling's id is dead once a merge lands: if that is the page being shown, the app
 * moves to the kept artist. An end no panel shows is a toast.
 */
export const followMergeJob = async (job: {
    kind: MergeJobKind;
    ndId: string;
    /** The merge as asked for; an undo moves nobody. */
    plan: null | { fromNdId: string; ndId: string };
    rowId: string;
    seedState: string;
}): Promise<void> => {
    const { kind, ndId, plan, rowId } = job;
    if (!mergeJobs.begin(ndId, { ended: false, kind, rowId, state: null })) return;
    await runJob<LbBotMergeRow>({
        id: rowId,
        isCurrent: () => true,
        now: () => Date.now(),
        onEnd: (ended) => {
            overridesChanged();
            const leave =
                plan && ended.phase === 'settled'
                    ? decideMergeLeave({
                          fromNdId: plan.fromNdId,
                          intoNdId: plan.ndId,
                          pathname: currentRoutePath(),
                      })
                    : null;
            const leaves = leave?.kind === 'artist';
            if (leaves || !blockOnScreen(ndId)) {
                if (mergeJobs.get(ndId)?.rowId === rowId) mergeJobs.clear(ndId);
                toastLanding(mergeLandingToast({ kind, phase: ended.phase, row: ended.row }));
            }
            if (leaves) {
                leaveTo(
                    generatePath(AppRoute.LIBRARY_ALBUM_ARTISTS_DETAIL, {
                        albumArtistId: leave.id,
                    }),
                );
            }
        },
        onState: (state) => mergeJobs.update(rowId, state, state.phase !== 'polling'),
        read: readMergeRow,
        seedState: job.seedState,
        spec: kind === 'undo' ? UNDO_SPEC : MERGE_SPEC,
        wait: waitFor,
    });
};
