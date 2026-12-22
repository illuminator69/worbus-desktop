import { useEffect, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import { albumMatchJobs, followAlbumJob } from '/@/renderer/features/lbbot/hooks/follow-album-job';
import {
    removeAlbumOverride,
    useAlbumOverrideState,
    useAlbumRgidLookup,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';
import {
    AlbumFailure,
    type AlbumJobKind,
    APPLY_SPEC,
    describeAlbumFailure,
    REMOVE_SPEC,
    undoKind,
    wasFinished,
} from '/@/renderer/features/lbbot/utils/album-override';
import { useMountedRef } from '/@/renderer/features/page-box/page-box';
import { pageBoxes } from '/@/renderer/features/page-box/page-boxes';
import { toast } from '/@/shared/components/toast/toast';
import { Album } from '/@/shared/types/domain-types';
import { LbBotAlbumOverrideRow } from '/@/shared/types/lbbot-types';

export type AlbumChange = ReturnType<typeof useAlbumChange>;

export type FailedAt = 'apply' | 'cover' | 'undo';

export const useAlbumMatchJob = (albumId: string) =>
    useSyncExternalStore(albumMatchJobs.subscribe, () => albumMatchJobs.get(albumId));

/**
 * What the album box's two views (which release, the cover alone) have in common: the album as lb-bot
 * has it, its release group, a change being sent, a refusal, Undo and the job that follows.
 */
export const useAlbumChange = (album: Album, boxKey: string) => {
    const { t } = useTranslation();
    const albumId = album.id;
    /** The artist page to land on when the album's new id is not known yet. */
    const artistId = album.albumArtists?.[0]?.id ?? '';

    const job = useAlbumMatchJob(albumId);
    const stateQuery = useAlbumOverrideState(albumId, !job);
    const answer = stateQuery.data;
    const state = answer?.ok ? (answer.data ?? null) : null;
    const stateFailure = answer && !answer.ok ? describeAlbumFailure(answer) : null;

    // The release group: lb-bot's own, else one validated lookup (never the first hit).
    const needsLookup = !!state && !state.rgid;
    const lookup = useAlbumRgidLookup(state?.artist ?? '', state?.album ?? '', needsLookup);
    const rgid = state?.rgid || lookup.data?.rgid || '';
    const lookupDeclined =
        needsLookup && !lookup.isFetching && !lookup.isError && lookup.data === null;

    const [busy, setBusy] = useState(false);
    const [failure, setFailure] = useState<(AlbumFailure & { at: FailedAt }) | null>(null);

    /** lb-bot has the job: it is followed from here on, with or without this box. */
    const follow = (
        kind: AlbumJobKind,
        id: string,
        seedState: string,
        startRow: LbBotAlbumOverrideRow | null,
    ) =>
        followAlbumJob({
            album: album.name,
            albumId,
            artistId,
            kind,
            rowId: id,
            seedState,
            startRow,
        });

    // An override that is still being worked on when the box opens is followed, not offered a second
    // apply, unless it already ended at rest and was dismissed (X3). Seeded from the row's state so
    // a job already failed ends at the first tick.
    const running = state?.override;
    useEffect(() => {
        if (!running || job) return;
        const kind = REMOVE_SPEC.active.includes(running.state)
            ? undoKind(running)
            : APPLY_SPEC.active.includes(running.state)
              ? 'apply'
              : null;
        if (!kind || wasFinished(running, kind === 'apply' ? APPLY_SPEC : REMOVE_SPEC)) return;
        followAlbumJob({
            album: album.name,
            albumId,
            artistId,
            kind,
            rowId: running.id,
            seedState: running.state,
            startRow: running,
        });
    }, [album.name, albumId, artistId, job, running]);

    // A refusal that comes back to a box closed or a page left meanwhile is still said.
    const mounted = useMountedRef();
    /** Whether the box that asked is still there to show the answer. */
    const shown = () => mounted.current && pageBoxes.isOpen(boxKey);
    const refused = (at: FailedAt, found: AlbumFailure, reason = found.message) => {
        if (!shown()) {
            toast.error({
                message: t('naviConnect.matchBox.notChanged', { album: album.name, reason }),
            });
            return;
        }
        setFailure({ ...found, at });
    };

    const undo = async (target: LbBotAlbumOverrideRow) => {
        setBusy(true);
        setFailure(null);
        const result = await removeAlbumOverride(target.id);
        setBusy(false);
        if (!result.ok || !result.data) {
            refused('undo', describeAlbumFailure(result));
            return;
        }
        // The row held NOW decides whether the undo moves the album's id (X7).
        follow(undoKind(target), result.data.id, result.data.state, target);
    };

    return {
        busy,
        failure,
        follow,
        job,
        lookup,
        lookupDeclined,
        needsLookup,
        refused,
        rgid,
        running,
        setBusy,
        setFailure,
        shown,
        state,
        stateFailure,
        stateQuery,
        undo,
    };
};
