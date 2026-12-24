import { useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import { allows } from '/@/renderer/features/hub/utils/hub-roles';
import { AlbumCoverView } from '/@/renderer/features/lbbot/components/album-cover-view';
import { AlbumEditionsView } from '/@/renderer/features/lbbot/components/album-editions-view';
import { EditionCardsSkeleton } from '/@/renderer/features/lbbot/components/edition-cards';
import {
    FailedLine,
    JobFailures,
    StillWorking,
} from '/@/renderer/features/lbbot/components/job-failures';
import { albumMatchJobs } from '/@/renderer/features/lbbot/hooks/follow-album-job';
import {
    useAlbumChange,
    useAlbumMatchJob,
} from '/@/renderer/features/lbbot/hooks/use-album-change';
import {
    useAlbumOverrideControls,
    useLbBotAvailable,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { useServerAway } from '/@/renderer/features/lbbot/hooks/use-server-away';
import {
    type AlbumJobKind,
    isRunning,
    jobProgress,
    outcomeSentence,
} from '/@/renderer/features/lbbot/utils/album-override';
import { PageBox } from '/@/renderer/features/page-box/page-box';
import { pageBoxes, pageBoxKey } from '/@/renderer/features/page-box/page-boxes';
import { useHubRoles } from '/@/renderer/store/hub.store';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Progress } from '/@/shared/components/progress/progress';
import { Skeleton } from '/@/shared/components/skeleton/skeleton';
import { Stack } from '/@/shared/components/stack/stack';
import { Text } from '/@/shared/components/text/text';
import { Album } from '/@/shared/types/domain-types';
import { LbBotAlbumOverrideRow } from '/@/shared/types/lbbot-types';

/**
 * The album page's box about MusicBrainz (I-022), above the gaps box, with two views: which release
 * the album is ("Fix match") and its cover alone ("Change cover"). One box, so one is open at a time
 * and there is one place for a job. The job is followed outside this component (`followAlbumJob`), so
 * the box can be closed or the page left, and the result and Undo are here when the album comes back
 * under its new id.
 *
 * Every sentence states only what lb-bot answered. In particular nothing here says whether a
 * favourite, rating or play count survives: that is not measured. Worbus for Android keeps its sheet
 * (PROTOCOL §15.5).
 */
export const AlbumMatchBox = ({ album }: { album: Album }) => {
    const { t } = useTranslation();
    const boxKey = pageBoxKey('albumMatch', album.id);
    const job = useAlbumMatchJob(album.id);
    // A box folding away keeps the view it had.
    const asked = useSyncExternalStore(pageBoxes.subscribe, () => pageBoxes.viewOf(boxKey));
    const [view, setView] = useState(asked);
    if (asked && asked !== view) setView(asked);
    return (
        <PageBox
            boxKey={boxKey}
            // A result goes with its box; a job still running does not, and shows again on opening.
            onClose={() => {
                if (albumMatchJobs.get(album.id)?.ended) albumMatchJobs.clear(album.id);
            }}
            stage={job ? 'job' : view}
            title={
                view === 'cover'
                    ? t('naviConnect.matchBox.changeCover')
                    : t(job ? 'naviConnect.matchBox.fixMatch' : 'naviConnect.matchBox.which')
            }
        >
            {/* Asked for again after a job, it starts anew: no pick, no fold left open. */}
            <AlbumMatchBody
                album={album}
                boxKey={boxKey}
                key={job ? 'job' : view}
                view={view === 'cover' ? 'cover' : 'match'}
            />
        </PageBox>
    );
};

const AlbumMatchBody = ({
    album,
    boxKey,
    view,
}: {
    album: Album;
    boxKey: string;
    view: 'cover' | 'match';
}) => {
    const available = useLbBotAvailable();
    const away = useServerAway();
    const controls = useAlbumOverrideControls();
    // Worbus P2: a demotion while the box is open hides the controls; say why.
    const roles = useHubRoles();
    const change = useAlbumChange(album, boxKey);
    const { busy, failure, job, running, state, stateFailure, stateQuery, undo } = change;

    if (job) {
        return (
            <div data-match-stage={job.ended ? 'ended' : 'running'}>
                <JobView
                    busy={busy || !controls}
                    failure={failure?.message ?? ''}
                    kind={job.kind}
                    onClose={() => pageBoxes.close(boxKey)}
                    onUndo={(row) => void undo(row)}
                    phase={job.state?.phase ?? 'polling'}
                    row={job.state?.row ?? (running && isRunning(running.state) ? running : null)}
                />
            </div>
        );
    }

    if (!controls) {
        return (
            <div data-match-stage="unsupported">
                <Text isMuted size="sm">
                    {!available
                        ? away && `${away}, so nothing can be changed right now.`
                        : !allows(roles, 'albumMatch')
                          ? 'Only an admin of this server can change this.'
                          : 'Your Worbus Server needs an update to change albums.'}
                </Text>
            </div>
        );
    }

    if (stateFailure) {
        return (
            <div data-match-stage="failed">
                {stateFailure.kind === 'older' ? (
                    <Text isMuted size="sm">
                        {stateFailure.message}
                    </Text>
                ) : (
                    <FailedLine
                        message={stateFailure.message}
                        onRetry={
                            stateFailure.kind === 'retry'
                                ? () => void stateQuery.refetch()
                                : undefined
                        }
                    />
                )}
            </div>
        );
    }

    if (view === 'cover') {
        return <AlbumCoverView album={album} change={change} state={state} />;
    }

    if (!state) {
        return (
            <div data-match-stage="loading">
                <Stack gap="sm">
                    <Skeleton height={16} width="60%" />
                    <EditionCardsSkeleton />
                </Stack>
            </div>
        );
    }

    return <AlbumEditionsView album={album} change={change} state={state} />;
};

/** A change lb-bot is making or has made: progress, then what it did, its problems and Undo. */
const JobView = ({
    busy,
    failure,
    kind,
    onClose,
    onUndo,
    phase,
    row,
}: {
    busy: boolean;
    failure: string;
    kind: AlbumJobKind;
    onClose: () => void;
    onUndo: (row: LbBotAlbumOverrideRow) => void;
    phase: string;
    row: LbBotAlbumOverrideRow | null;
}) => {
    const { t } = useTranslation();
    const progress = jobProgress(kind, row);
    if (phase === 'polling') {
        return (
            <Stack gap="xs">
                <Text size="sm">{progress.text}</Text>
                {progress.bar && <Progress value={progress.percent} />}
                <Text isMuted size="sm">
                    {t('naviConnect.matchBox.leaveAnyTime')}
                </Text>
            </Stack>
        );
    }
    return (
        <Stack gap="xs">
            {phase === 'settled' && (
                <Text role="status" size="sm">
                    {outcomeSentence(kind, row)}
                </Text>
            )}
            {phase === 'failed' && <FailedLine message={outcomeSentence(kind, row)} />}
            {phase === 'gone' && (
                <FailedLine message="Your Worbus Server no longer has this change." />
            )}
            {phase === 'timeout' && <StillWorking section="albums" />}
            {/* Whenever the row failed or carries any problem, for both kinds: lb-bot's
                reasons say what a second Undo will do. */}
            {row && <JobFailures failures={row.failures} />}
            {phase === 'failed' && kind === 'apply' && (
                <Text isMuted size="xs">
                    Undo restores the tags that were written.
                </Text>
            )}
            <Group gap="sm">
                {row && ((phase === 'settled' && kind === 'apply') || phase === 'failed') && (
                    <Button
                        data-match-undo=""
                        disabled={busy}
                        onClick={() => onUndo(row)}
                        size="compact-sm"
                        variant="default"
                    >
                        Undo
                    </Button>
                )}
                <Button onClick={onClose} size="compact-sm" variant="subtle">
                    {t('common.close')}
                </Button>
            </Group>
            {failure && <FailedLine message={failure} />}
        </Stack>
    );
};
