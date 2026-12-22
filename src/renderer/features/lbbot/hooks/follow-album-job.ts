import { followJob, type MatchView, openMatch } from '/@/renderer/features/lbbot/album-match-rules';
import { readAlbumRow } from '/@/renderer/features/lbbot/hooks/use-lbbot';
import {
    type AlbumJobKind,
    type LandingToast,
    type PollState,
} from '/@/renderer/features/lbbot/utils/album-override';
import { leaveAfterAlbumJob } from '/@/renderer/features/lbbot/utils/leave-album';
import { currentRoutePath } from '/@/renderer/features/lbbot/utils/leave-page';
import { pageBoxes, type PageBoxOpener } from '/@/renderer/features/page-box/page-boxes';
import { createPageJobs } from '/@/renderer/features/page-box/page-jobs';
import { queryClient } from '/@/renderer/lib/react-query';
import { toast } from '/@/shared/components/toast/toast';
import { LbBotAlbumOverrideRow } from '/@/shared/types/lbbot-types';

/** The album match jobs this app follows, by the album page they belong to. */
export const albumMatchJobs = createPageJobs<AlbumJobKind, PollState>();

/** "Fix match", "Change cover" and "Wrong edition?": the box in the album page ({@link openMatch}). */
export const openAlbumMatch = (
    albumId: string,
    opener: null | PageBoxOpener,
    view: MatchView = 'match',
): void => openMatch(albumId, opener, { boxes: pageBoxes, jobs: albumMatchJobs }, view);

/** A job's end as a toast (the merge's too). */
export const toastLanding = ({ text, tone }: LandingToast): void => {
    toast[tone]({ message: text });
};

/** The lists that show overrides and merges (Library Matches, the artist's match) are read again. */
export const overridesChanged = (): void => {
    void queryClient.invalidateQueries({ queryKey: ['lbbot', 'overrides'], refetchType: 'all' });
};

export const waitFor = (ms: number): Promise<void> =>
    new Promise((resolve) => {
        window.setTimeout(resolve, ms);
    });

/**
 * Follow an apply or an undo to its end, whether or not the box that started it is still there:
 * `followJob` with the app's own stores, lb-bot and router. `startRow` is the row held before the
 * job began (X7), `seedState` the state of the POST's own answer (X1).
 */
export const followAlbumJob = (job: {
    album: string;
    albumId: string;
    artistId: string;
    kind: AlbumJobKind;
    rowId: string;
    seedState: string;
    startRow: LbBotAlbumOverrideRow | null;
}): void => {
    void followJob(job, {
        boxes: pageBoxes,
        changed: overridesChanged,
        jobs: albumMatchJobs,
        leave: (ended, beforeLeave) =>
            leaveAfterAlbumJob({
                artistId: job.artistId,
                beforeLeave,
                deadAlbumId: job.albumId,
                ended,
                kind: job.kind === 'apply' ? 'apply' : 'remove',
                startRow: job.startRow,
            }),
        now: () => Date.now(),
        pathname: currentRoutePath,
        read: readAlbumRow,
        toast: toastLanding,
        wait: waitFor,
    });
};
