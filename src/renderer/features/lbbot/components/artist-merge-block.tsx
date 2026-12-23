import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import {
    FailedLine,
    JobFailures,
    StillWorking,
} from '/@/renderer/features/lbbot/components/job-failures';
import {
    followMergeJob,
    mergeJobs,
    showMergeBlock,
} from '/@/renderer/features/lbbot/hooks/follow-merge-job';
import {
    startArtistMerge,
    undoArtistMerge,
    useLbBotAvailable,
    useLbBotSiblings,
    useMergeControls,
    useMergePreview,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { canTryAgain, jobProgress } from '/@/renderer/features/lbbot/utils/album-override';
import {
    defaultKeep,
    describeMergeFailure,
    mergeableOthers,
    mergeBlockView,
    mergeOutcomeSentence,
    planMerge,
    previewSentence,
    siblingGroupFor,
} from '/@/renderer/features/lbbot/utils/artist-merge';
import { TuckedFold, useMountedRef } from '/@/renderer/features/page-box/page-box';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Progress } from '/@/shared/components/progress/progress';
import { Stack } from '/@/shared/components/stack/stack';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';
import { LbBotMergeRow } from '/@/shared/types/lbbot-types';

/**
 * "Merge into one name" (I-023), at the foot of the artist match: one folded line, "Listed
 * under 2 names", when lb-bot lists this artist in a group of library artists with the same
 * MusicBrainz id (`siblings`) and the hub advertises the merge route. Unfolded: pick the other
 * spelling (when there are several), which name to keep (default: the one with the most
 * albums), read lb-bot's "N files in M albums", apply. The merge is followed outside this
 * component (`followMergeJob`), so coming back shows the running one. Undo is in the Library
 * Matches page. Every sentence is a field of an answer.
 */

export const ArtistMergeBlock = ({ ndId }: { ndId: string }) => {
    const { t } = useTranslation();
    const available = useLbBotAvailable();
    const controls = useMergeControls();
    const group = siblingGroupFor(useLbBotSiblings(), ndId);
    const job = useSyncExternalStore(mergeJobs.subscribe, () => mergeJobs.get(ndId));

    // X5: collaboration credits are not spellings - never offered, never merged.
    const others = mergeableOthers(group, ndId);
    const [otherPick, setOtherPick] = useState('');
    const [keepPick, setKeepPick] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [open, setOpen] = useState(false);
    const root = useRef<HTMLDivElement>(null);
    const mounted = useMountedRef();

    const self = group?.artists.find((a) => a.ndArtistId === ndId);
    const otherId = others.some((a) => a.ndArtistId === otherPick)
        ? otherPick
        : (others[0]?.ndArtistId ?? '');
    const other = others.find((a) => a.ndArtistId === otherId);
    const pair = [self, other].filter((a): a is NonNullable<typeof a> => !!a);
    const keepId = pair.some((a) => a.ndArtistId === keepPick) ? keepPick : defaultKeep(pair);
    const plan = planMerge(ndId, otherId, keepId);

    const preview = useMergePreview(plan, !!plan && open && !job);
    const previewFailure =
        preview.data && !preview.data.ok ? describeMergeFailure(preview.data) : null;
    const counts = preview.data?.ok ? preview.data.data : null;

    const view = mergeBlockView({
        controls,
        hasOthers: !!group && others.length > 0,
        poll: job ? { kind: job.kind, row: job.state?.row ?? null } : null,
    });
    // On the screen: the end of this artist's merge is said here, not in a toast.
    const isShown = view.kind !== 'hidden';
    useEffect(() => {
        if (!isShown || !root.current) return undefined;
        return showMergeBlock(ndId, root.current);
    }, [isShown, ndId]);
    if (!isShown) return null;

    const phase = job?.state?.phase ?? 'polling';
    const row: LbBotMergeRow | null = job?.state?.row ?? null;
    const isUndo = job?.kind === 'undo';
    const progress = jobProgress(isUndo ? 'undo' : 'merge', row);

    /** A refusal that comes back after the panel closed is still said, with the artist's name. */
    const refused = (message: string) => {
        if (mounted.current) setError(message);
        else toast.error({ message: [self?.name, message].filter(Boolean).join(': ') });
    };

    const merge = async () => {
        if (!plan) return;
        setBusy(true);
        setError('');
        const result = await startArtistMerge(plan);
        setBusy(false);
        if (!result.ok || !result.data) {
            refused(describeMergeFailure(result).message);
            return;
        }
        followMergeJob({
            kind: 'merge',
            ndId,
            plan,
            rowId: result.data.id,
            seedState: result.data.state,
        });
    };

    const undo = async () => {
        if (!row) return;
        setBusy(true);
        setError('');
        const result = await undoArtistMerge(row.id);
        setBusy(false);
        if (!result.ok || !result.data) {
            refused(describeMergeFailure(result).message);
            return;
        }
        followMergeJob({
            kind: 'undo',
            ndId,
            plan: null,
            rowId: result.data.id,
            seedState: result.data.state,
        });
    };

    return (
        <Stack data-merge-block={view.kind} gap="xs" ref={root}>
            {view.kind === 'form' && (
                <div>
                    <Button
                        aria-expanded={open}
                        data-merge-toggle=""
                        onClick={() => setOpen((value) => !value)}
                        size="compact-sm"
                        variant="subtle"
                    >
                        {t('naviConnect.matchBox.listedUnder', { count: others.length + 1 })}
                    </Button>
                </div>
            )}
            <TuckedFold
                gap="var(--theme-spacing-xs)"
                name="merge"
                open={open && view.kind === 'form'}
                revealed={!open ? '' : preview.data ? 'counted' : 'open'}
            >
                <Stack gap="xs">
                    <Text fw={600} size="sm">
                        Merge into one name
                    </Text>
                    <Text isMuted size="sm">
                        Your library lists this artist under more than one spelling, all with the
                        same MusicBrainz id.
                    </Text>
                    {others.length > 1 && (
                        <Group gap="xs">
                            {others.map((a) => (
                                <Button
                                    key={a.ndArtistId}
                                    onClick={() => setOtherPick(a.ndArtistId)}
                                    size="compact-sm"
                                    variant={a.ndArtistId === otherId ? 'filled' : 'default'}
                                >
                                    {a.name}
                                </Button>
                            ))}
                        </Group>
                    )}
                    <Text size="sm">Keep this name:</Text>
                    <Group gap="xs">
                        {pair.map((a) => (
                            <Button
                                key={a.ndArtistId}
                                onClick={() => setKeepPick(a.ndArtistId)}
                                size="compact-sm"
                                variant={a.ndArtistId === keepId ? 'filled' : 'default'}
                            >
                                {`${a.name} (${a.albums} ${a.albums === 1 ? 'album' : 'albums'})`}
                            </Button>
                        ))}
                    </Group>
                    {preview.isFetching && (
                        <Text isMuted size="sm">
                            Counting what would change…
                        </Text>
                    )}
                    {counts && (
                        <Text size="sm">
                            {`This would retag ${previewSentence(counts.files, counts.albums)} to “${counts.into.name}”.`}
                        </Text>
                    )}
                    {previewFailure && previewFailure.kind !== 'older' && (
                        <FailedLine
                            message={previewFailure.message}
                            onRetry={
                                canTryAgain(previewFailure)
                                    ? () => void preview.refetch()
                                    : undefined
                            }
                        />
                    )}
                    {error && <FailedLine message={error} />}
                    <Group>
                        <Button
                            disabled={busy || !available || !plan || !counts}
                            loading={busy}
                            onClick={() => void merge()}
                            size="compact-sm"
                            variant="filled"
                        >
                            Merge
                        </Button>
                    </Group>
                </Stack>
            </TuckedFold>
            {view.kind === 'job' && (
                <Stack gap="xs">
                    {view.from && view.into && (
                        <Text isMuted size="sm">
                            {isUndo ? `${view.into} → ${view.from}` : `${view.from} → ${view.into}`}
                        </Text>
                    )}
                    {phase === 'polling' && (
                        <>
                            <Text size="sm">{progress.text}</Text>
                            {progress.bar && <Progress value={progress.percent} />}
                        </>
                    )}
                    {phase === 'settled' && (
                        <Text role="status" size="sm">
                            {mergeOutcomeSentence(isUndo ? 'undo' : 'merge', row)}
                        </Text>
                    )}
                    {phase === 'failed' && (
                        <FailedLine
                            message={mergeOutcomeSentence(isUndo ? 'undo' : 'merge', row)}
                        />
                    )}
                    {phase === 'gone' && (
                        <FailedLine message="Your Worbus Server no longer has this merge." />
                    )}
                    {phase === 'timeout' && <StillWorking section="merged" />}
                    {/* Whenever the row failed or carries any problem, merge and undo alike. */}
                    {row && <JobFailures failures={row.failures} />}
                    {phase === 'failed' && !isUndo && (
                        <Text isMuted size="xs">
                            Undo puts back the names that were written.
                        </Text>
                    )}
                    {row && ((phase === 'settled' && !isUndo) || phase === 'failed') && (
                        <Group gap="sm">
                            <Button
                                disabled={busy}
                                onClick={() => void undo()}
                                size="compact-sm"
                                variant="default"
                            >
                                Undo
                            </Button>
                        </Group>
                    )}
                    {error && <FailedLine message={error} />}
                </Stack>
            )}
        </Stack>
    );
};
