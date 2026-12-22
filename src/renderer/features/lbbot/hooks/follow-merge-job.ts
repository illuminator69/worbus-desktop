import { generatePath } from 'react-router';

import {
    overridesChanged,
    toastLanding,
    waitFor,
} from '/@/renderer/features/lbbot/hooks/follow-album-job';
import { readMergeRow } from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { type PollState } from '/@/renderer/features/lbbot/utils/album-override';
import { followMerge, type MergeJobKind } from '/@/renderer/features/lbbot/utils/artist-merge';
import { currentRoutePath, leaveTo } from '/@/renderer/features/lbbot/utils/leave-page';
import { createPageJobs } from '/@/renderer/features/page-box/page-jobs';
import { AppRoute } from '/@/renderer/router/routes';
import { LbBotMergeRow } from '/@/shared/types/lbbot-types';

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

/** {@link followMerge} with the app's own store, lb-bot and router. */
export const followMergeJob = (job: Parameters<typeof followMerge>[0]): void => {
    void followMerge(job, {
        changed: overridesChanged,
        jobs: mergeJobs,
        leave: (albumArtistId) =>
            leaveTo(generatePath(AppRoute.LIBRARY_ALBUM_ARTISTS_DETAIL, { albumArtistId })),
        now: () => Date.now(),
        onScreen: blockOnScreen,
        pathname: currentRoutePath,
        read: readMergeRow,
        toast: toastLanding,
        wait: waitFor,
    });
};
