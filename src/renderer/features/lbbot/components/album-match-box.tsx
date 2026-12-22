import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './gap-box.module.css';

import { allows } from '/@/renderer/features/hub/utils/hub-roles';
import {
    editionWords,
    type MatchJobKind,
    orderEditions,
    pasteOpen,
    shownEditions,
} from '/@/renderer/features/lbbot/album-match-rules';
import { AlbumMatchCovers } from '/@/renderer/features/lbbot/components/album-match-covers';
import { AlbumMatchPreview } from '/@/renderer/features/lbbot/components/album-match-preview';
import {
    type EditionCard,
    EditionCards,
    EditionCardsSkeleton,
} from '/@/renderer/features/lbbot/components/edition-cards';
import {
    FailedLine,
    JobFailures,
    StillWorking,
} from '/@/renderer/features/lbbot/components/job-failures';
import { albumMatchJobs, followAlbumJob } from '/@/renderer/features/lbbot/hooks/follow-album-job';
import {
    applyAlbumOverride,
    removeAlbumOverride,
    setAlbumCover,
    useAlbumCovers,
    useAlbumOverrideControls,
    useAlbumOverrideState,
    useAlbumPreview,
    useAlbumRgidLookup,
    useLbBotAlbumReleases,
    useLbBotAvailable,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';
import {
    albumCommit,
    AlbumFailure,
    APPLY_SPEC,
    canTryAgain,
    commitSentence,
    coverQuery,
    describeAlbumFailure,
    editionRows,
    extractReleaseMbid,
    forceAllowed,
    isRunning,
    jobProgress,
    outcomeSentence,
    PendingConfirm,
    poorMatchSentence,
    releaseUnchanged,
    releaseUrl,
    REMOVE_SPEC,
    rowStatusWords,
    summarizePreview,
    tagLineFor,
    wasFinished,
} from '/@/renderer/features/lbbot/utils/album-override';
import { forgetAlbumCovers } from '/@/renderer/features/lbbot/utils/forget-album-covers';
import { PageBox, TuckedFold, useMountedRef } from '/@/renderer/features/page-box/page-box';
import { pageBoxes, pageBoxKey } from '/@/renderer/features/page-box/page-boxes';
import { useHubRoles } from '/@/renderer/store/hub.store';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Progress } from '/@/shared/components/progress/progress';
import { Skeleton } from '/@/shared/components/skeleton/skeleton';
import { Stack } from '/@/shared/components/stack/stack';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';
import { Album } from '/@/shared/types/domain-types';
import { LbBotAlbumOverrideRow } from '/@/shared/types/lbbot-types';

/**
 * "Fix album match" (I-022) in the album page, above the gaps box: tell lb-bot which MusicBrainz
 * release an owned album is. Picking a release compares the files with it at once, and Apply sits
 * under that release; the file by file list, the paste field and the covers are folded. The job is
 * followed outside this component (`followAlbumJob`), so the box can be closed or the page left, and
 * the result and Undo are here when the album comes back under its new id.
 *
 * Every sentence states only what lb-bot answered. In particular nothing here says whether a
 * favourite, rating or play count survives: that is not measured. The one fixed sentence before
 * apply is {@link commitSentence}. Worbus for Android keeps its sheet (PROTOCOL §15.5).
 */
export const AlbumMatchBox = ({ album }: { album: Album }) => {
    const { t } = useTranslation();
    const boxKey = pageBoxKey('albumMatch', album.id);
    const job = useAlbumMatchJob(album.id);
    return (
        <PageBox
            boxKey={boxKey}
            // A result goes with its box; a job still running does not, and shows again on opening.
            onClose={() => {
                if (albumMatchJobs.get(album.id)?.ended) albumMatchJobs.clear(album.id);
            }}
            stage={job ? 'job' : 'choosing'}
            title={t(job ? 'naviConnect.matchBox.title' : 'naviConnect.matchBox.which')}
        >
            {/* Asked for again after a job, it starts anew: no pick, no fold left open. */}
            <AlbumMatchBody album={album} boxKey={boxKey} key={job ? 'job' : 'choosing'} />
        </PageBox>
    );
};

const useAlbumMatchJob = (albumId: string) =>
    useSyncExternalStore(albumMatchJobs.subscribe, () => albumMatchJobs.get(albumId));

const when = (epochSeconds: number): string =>
    epochSeconds > 0 ? new Date(epochSeconds * 1000).toLocaleString() : '';

type FailedAt = 'apply' | 'cover' | 'undo';

const AlbumMatchBody = ({ album, boxKey }: { album: Album; boxKey: string }) => {
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const available = useLbBotAvailable();
    const controls = useAlbumOverrideControls();
    // Worbus P2: a demotion while the box is open hides the controls; say why.
    const roles = useHubRoles();
    const albumId = album.id;
    /** The artist page to land on when the album's new id is not known yet. */
    const artistId = album.albumArtists?.[0]?.id ?? '';

    const job = useAlbumMatchJob(albumId);
    const stateQuery = useAlbumOverrideState(albumId, !job);
    const answer = stateQuery.data;
    const state = answer?.ok ? answer.data : null;
    const stateFailure = answer && !answer.ok ? describeAlbumFailure(answer) : null;

    // The release group: lb-bot's own, else one validated lookup (never the first hit).
    const needsLookup = !!state && !state.rgid;
    const lookup = useAlbumRgidLookup(state?.artist ?? '', state?.album ?? '', needsLookup);
    const rgid = state?.rgid || lookup.data?.rgid || '';
    const lookupDeclined =
        needsLookup && !lookup.isFetching && !lookup.isError && lookup.data === null;

    const editions = useLbBotAlbumReleases(rgid || null);
    const editionsFailed = !!rgid && !editions.isFetching && editions.data === null;
    const files = state?.tracks.length ?? 0;
    const rows = useMemo(
        () =>
            orderEditions(
                editionRows(editions.data?.variants ?? [], state?.releaseMbid ?? ''),
                files,
            ),
        [editions.data, files, state?.releaseMbid],
    );

    const [picked, setPicked] = useState<null | string>(null);
    const [showAll, setShowAll] = useState(false);
    const [pasted, setPasted] = useState('');
    const [pasteAsked, setPasteAsked] = useState(false);
    const [pasteShown, setPasteShown] = useState(false);
    const [coversShown, setCoversShown] = useState(false);
    const [coverUrl, setCoverUrl] = useState('');
    const [coverSaved, setCoverSaved] = useState(false);
    const [busy, setBusy] = useState(false);
    const [failure, setFailure] = useState<(AlbumFailure & { at: FailedAt }) | null>(null);
    const [confirm, setConfirm] = useState<null | PendingConfirm>(null);

    // The paste field, once open, stays for the visit: a later answer does not fold it.
    const pasteWanted = pasteOpen({
        asked: pasteAsked,
        editions: rgid && editions.data ? rows.length : null,
        failed: (needsLookup && lookup.isError) || editionsFailed,
        noGroup: lookupDeclined,
    });
    if (pasteWanted && !pasteShown) setPasteShown(true);
    const parsed = extractReleaseMbid(pasted);
    const listed = (releaseMbid: string) => rows.some((row) => row.releaseMbid === releaseMbid);
    const ownCard = parsed && !listed(parsed) ? parsed : null;

    const preview = useAlbumPreview(albumId, job ? null : picked);
    const previewData = preview.data?.ok ? preview.data.data : null;
    const previewFailure =
        preview.data && !preview.data.ok ? describeAlbumFailure(preview.data) : null;
    const summary = previewData ? summarizePreview(previewData) : null;
    // The pasted release's own name, kept for its card while another one is picked.
    const pastedRead = useAlbumPreview(albumId, job ? null : ownCard).data;
    const pastedRelease = pastedRead?.ok ? pastedRead.data?.release : undefined;

    // X8: a release that is not one of the listed editions (a pasted id) is asked
    // for by its own id alone; the album's old release group is not its group.
    const coverAsk = coverQuery({
        current: state?.releaseMbid ?? '',
        listed: new Set(rows.map((edition) => edition.releaseMbid)),
        picked,
        rgid,
    });
    // Not for a release lb-bot refused: nothing about it can be saved.
    const coversOffered = picked ? !!previewData || preview.isFetching : !!rgid;
    const coversOpen = coversShown && coversOffered;
    const covers = useAlbumCovers(
        coverAsk.rgid,
        coverAsk.releaseMbid,
        !!state && !job && coversOpen,
    );
    const coverList = covers.data?.ok ? (covers.data.data ?? []) : null;
    const coverFailure = covers.data && !covers.data.ok ? describeAlbumFailure(covers.data) : null;

    /** Another release: a cover, an error and a poor_match question belonged to the one before. */
    const pick = (releaseMbid: null | string) => {
        if (releaseMbid === picked) return;
        setPicked(releaseMbid);
        setCoverUrl('');
        setCoverSaved(false);
        setFailure(null);
        setConfirm(null);
    };

    /** A pasted id or address that reads as one is compared at once. */
    const paste = (text: string) => {
        const next = extractReleaseMbid(text);
        setPasted(text);
        if (next) pick(next);
        else if (picked && picked === ownCard) pick(null);
    };

    const chooseCover = (url: string) => {
        setCoverUrl(url);
        setCoverSaved(false);
    };

    /** lb-bot has the job: it is followed from here on, with or without this box. */
    const follow = (
        kind: MatchJobKind,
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
            ? 'remove'
            : APPLY_SPEC.active.includes(running.state)
              ? 'apply'
              : null;
        if (!kind || wasFinished(running, kind === 'remove' ? REMOVE_SPEC : APPLY_SPEC)) return;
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
    const refused = (at: FailedAt, found: AlbumFailure, reason = found.message) => {
        if (!mounted.current || !pageBoxes.isOpen(boxKey)) {
            toast.error({
                message: t('naviConnect.matchBox.notChanged', { album: album.name, reason }),
            });
            return;
        }
        setFailure({ ...found, at });
    };

    // A confirmation only counts for the release it was asked about.
    const pending = forceAllowed(confirm, picked ?? '') ? confirm : null;

    const commit = albumCommit({
        changing: summary ? summary.changing : null,
        coverChosen: !!coverUrl,
        current: state?.releaseMbid ?? '',
        picked,
    });

    const apply = async (wantForce: boolean) => {
        if (!picked) return;
        const force = wantForce && forceAllowed(confirm, picked);
        setBusy(true);
        setFailure(null);
        const result = await applyAlbumOverride({
            albumId,
            coverUrl: coverUrl || undefined,
            force,
            releaseMbid: picked,
        });
        setBusy(false);
        if (!result.ok || !result.data) {
            const found = describeAlbumFailure(result);
            if (
                found.kind === 'poor_match' &&
                found.matched !== undefined &&
                found.total !== undefined
            ) {
                if (mounted.current && pageBoxes.isOpen(boxKey)) {
                    setConfirm({ matched: found.matched, releaseMbid: picked, total: found.total });
                } else {
                    // The question has nowhere to be answered: only what it is about.
                    refused(
                        'apply',
                        found,
                        found.message.slice(0, found.message.lastIndexOf('. ') + 1),
                    );
                }
            } else {
                setConfirm(null);
                refused('apply', found);
            }
            return;
        }
        setConfirm(null);
        follow('apply', result.data.id, result.data.state, null);
    };

    // The cover alone: the release stays and no tag is rewritten. The POST is
    // synchronous, so its own 200 is the answer - the row is not followed (it would
    // read as an apply of 0 files, or show an older row's counts).
    const saveCoverOnly = async () => {
        if (!coverUrl) return;
        setBusy(true);
        setFailure(null);
        setCoverSaved(false);
        const result = await setAlbumCover(albumId, coverUrl);
        setBusy(false);
        if (!result.ok || !result.data) {
            refused('cover', describeAlbumFailure(result));
            return;
        }
        setCoverSaved(true);
        setCoverUrl('');
        // Review M2: the folder cover is written; the covers this session keeps are dropped now and
        // again on the `library` frame lb-bot sends once Navidrome has rescanned the album.
        forgetAlbumCovers([albumId]);
        // The row it created (or updated) is what Undo needs; the lists follow.
        void queryClient.invalidateQueries({
            queryKey: ['lbbot', 'overrides'],
            refetchType: 'all',
        });
        void stateQuery.refetch();
    };

    const undo = async (target: LbBotAlbumOverrideRow) => {
        setBusy(true);
        setFailure(null);
        setCoverSaved(false);
        const result = await removeAlbumOverride(target.id);
        setBusy(false);
        if (!result.ok || !result.data) {
            refused('undo', describeAlbumFailure(result));
            return;
        }
        // The row held NOW decides whether the undo moves the album's id (X7).
        follow('remove', result.data.id, result.data.state, target);
    };

    const failedAt = (at: FailedAt, onRetry: () => void) =>
        failure?.at === at && (
            <FailedLine
                message={failure.message}
                onRetry={failure.kind === 'retry' ? onRetry : undefined}
            />
        );

    // ---- focus ------------------------------------------------------------
    const pasteRef = useRef<HTMLInputElement>(null);
    useEffect(() => {
        if (pasteAsked) pasteRef.current?.focus({ preventScroll: true });
    }, [pasteAsked]);
    // The question takes Apply's place and its focus, never the button that answers it.
    const questionRef = useRef<HTMLParagraphElement>(null);
    const asking = !!pending;
    useEffect(() => {
        if (asking) questionRef.current?.focus({ preventScroll: true });
    }, [asking]);

    // ---- rendering --------------------------------------------------------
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
                        ? 'lb-bot is not reachable, so nothing can be changed right now.'
                        : !allows(roles, 'albumMatch')
                          ? 'Only an admin of this server can change this.'
                          : 'This lb-bot is older and cannot fix album matches yet.'}
                </Text>
            </div>
        );
    }

    if (!state) {
        return (
            <div data-match-stage={stateFailure ? 'failed' : 'loading'}>
                {!stateFailure && (
                    <Stack gap="sm">
                        <Skeleton height={16} width="60%" />
                        <EditionCardsSkeleton />
                    </Stack>
                )}
                {stateFailure && stateFailure.kind !== 'older' && (
                    <FailedLine
                        message={stateFailure.message}
                        onRetry={
                            stateFailure.kind === 'retry'
                                ? () => void stateQuery.refetch()
                                : undefined
                        }
                    />
                )}
                {stateFailure?.kind === 'older' && (
                    <Text isMuted size="sm">
                        {stateFailure.message}
                    </Text>
                )}
            </div>
        );
    }

    // The album's own title is on the page already.
    const tagged = rows.find((edition) => edition.current);
    const tagLine = tagLineFor({
        files,
        job: false,
        listed: tagged
            ? { ...tagged, title: tagged.title === state.album ? '' : tagged.title }
            : null,
        releaseMbid: state.releaseMbid,
    });
    const shown = shownEditions(rows, showAll, picked);
    const cards: EditionCard[] = shown.map((edition) => ({
        ...editionWords(edition, state.album),
        current: edition.current,
        releaseMbid: edition.releaseMbid,
    }));
    if (ownCard) {
        // A card of its own: it names the release before Apply can be pressed.
        const words = pastedRelease && editionWords({ ...pastedRelease, label: '' }, '');
        cards.unshift({
            current: ownCard === state.releaseMbid,
            more: words && words.name !== pastedRelease.title ? words.name : '',
            name: pastedRelease
                ? [
                      pastedRelease.title,
                      pastedRelease.disambiguation && `(${pastedRelease.disambiguation})`,
                  ]
                      .filter(Boolean)
                      .join(' ')
                : ownCard,
            releaseMbid: ownCard,
        });
    }

    const underPicked = (
        <Stack gap="sm">
            {preview.isFetching && (
                <Text isMuted size="sm">
                    Comparing the files with this release…
                </Text>
            )}
            {!preview.isFetching && previewFailure && previewFailure.kind !== 'older' && (
                <FailedLine
                    message={previewFailure.message}
                    onRetry={canTryAgain(previewFailure) ? () => void preview.refetch() : undefined}
                />
            )}
            {!preview.isFetching && previewData && summary && (
                <>
                    <AlbumMatchPreview key={picked} preview={previewData} />
                    {pending && (
                        <Text data-match-poor="" ref={questionRef} size="sm" tabIndex={-1}>
                            {poorMatchSentence(pending.matched, pending.total)}
                        </Text>
                    )}
                    {(pending || commit === 'apply') && (
                        <Group gap="sm">
                            {pending ? (
                                <Button
                                    disabled={busy}
                                    key="anyway"
                                    loading={busy}
                                    onClick={() => void apply(true)}
                                    size="compact-sm"
                                    variant="filled"
                                >
                                    Apply anyway
                                </Button>
                            ) : (
                                <Button
                                    data-match-apply=""
                                    disabled={busy}
                                    key="apply"
                                    loading={busy}
                                    onClick={() => void apply(false)}
                                    size="compact-sm"
                                    variant="filled"
                                >
                                    Apply
                                </Button>
                            )}
                            {coverUrl && (
                                <Text data-match-new-cover="" size="sm">
                                    {t('naviConnect.matchBox.newCover')}
                                </Text>
                            )}
                            {!pending && (
                                <Text isMuted size="sm">
                                    {commitSentence(summary.changing)}
                                </Text>
                            )}
                        </Group>
                    )}
                    {failedAt('apply', () => void apply(!!pending))}
                </>
            )}
        </Stack>
    );

    const override = state.override;
    const undoButton = override && (
        <Button
            disabled={busy || stateQuery.isFetching || isRunning(override.state)}
            onClick={() => void undo(override)}
            size="compact-sm"
            variant="default"
        >
            Undo
        </Button>
    );

    return (
        <div data-match-stage="choosing">
            <Stack gap="sm">
                {tagLine.kind !== 'none' && (
                    <Text isMuted size="sm">
                        {tagLine.kind === 'untagged' && 'Not tagged with a MusicBrainz release.'}
                        {tagLine.kind === 'edition' && `Tagged as ${tagLine.text}.`}
                        {tagLine.kind === 'id' && (
                            <>
                                {'Tagged with MusicBrainz release '}
                                <a
                                    href={releaseUrl(tagLine.releaseMbid)}
                                    rel="noreferrer"
                                    target="_blank"
                                >
                                    {tagLine.releaseMbid}
                                </a>
                                {'.'}
                            </>
                        )}
                        {tagLine.files > 0 ? ` ${tagLine.files} files.` : ''}
                    </Text>
                )}
                {override && !(coverSaved && coversOpen) && (
                    <Stack gap="xs">
                        <Group gap="sm">
                            <Text isMuted size="sm">
                                {override.state === 'failed'
                                    ? `A change lb-bot made on ${when(override.setAt)} did not finish (${override.done} of ${override.total} files written).`
                                    : releaseUnchanged(override)
                                      ? `Cover changed by lb-bot on ${when(override.setAt)}.`
                                      : `Changed by lb-bot on ${when(override.setAt)}.`}
                                {rowStatusWords('album', override) && override.state !== 'failed'
                                    ? ` (${rowStatusWords('album', override)})`
                                    : ''}
                            </Text>
                            {undoButton}
                        </Group>
                        <JobFailures failures={override.failures} />
                        {failedAt('undo', () => void undo(override))}
                    </Stack>
                )}

                {needsLookup && lookup.isFetching && (
                    <>
                        <Text isMuted size="sm">
                            Looking up this album on MusicBrainz…
                        </Text>
                        <EditionCardsSkeleton />
                    </>
                )}
                {needsLookup && lookup.isError && (
                    <FailedLine
                        message="The release-group lookup failed, so the editions could not be listed."
                        onRetry={() => void lookup.refetch()}
                    />
                )}
                {lookupDeclined && (
                    <Text isMuted size="sm">
                        lb-bot does not know this album’s release group, so it cannot list its
                        editions. Paste a MusicBrainz release id or a musicbrainz.org/release/…
                        address below instead.
                    </Text>
                )}
                {rgid && editions.isFetching && !editions.data && (
                    <>
                        <Text isMuted size="sm">
                            Reading editions from MusicBrainz…
                        </Text>
                        <EditionCardsSkeleton />
                    </>
                )}
                {editionsFailed && (
                    <FailedLine
                        message="lb-bot could not read this album’s editions from MusicBrainz."
                        onRetry={() => void editions.refetch()}
                    />
                )}
                {rgid && editions.data && rows.length === 0 && (
                    <Text isMuted size="sm">
                        MusicBrainz lists no editions for this album.
                    </Text>
                )}

                {cards.length > 0 && (
                    <EditionCards
                        disabled={busy}
                        editions={cards}
                        onPick={pick}
                        picked={picked}
                        revealed={
                            picked && !preview.isFetching && preview.data
                                ? `${picked}${pending ? '?' : ''}`
                                : ''
                        }
                        underPicked={underPicked}
                    />
                )}

                <div className={styles.quiet}>
                    {rows.length > shown.length && (
                        <Button
                            data-match-show-all=""
                            onClick={() => setShowAll(true)}
                            size="compact-sm"
                            variant="subtle"
                        >
                            {t('naviConnect.matchBox.showAll', { count: rows.length })}
                        </Button>
                    )}
                    {!pasteShown && (
                        <Button
                            data-match-paste=""
                            onClick={() => setPasteAsked(true)}
                            size="compact-sm"
                            variant="subtle"
                        >
                            {t('naviConnect.matchBox.pasteRelease')}
                        </Button>
                    )}
                    {coversOffered && (
                        <Button
                            aria-expanded={coversOpen}
                            data-match-covers=""
                            onClick={() => setCoversShown((value) => !value)}
                            size="compact-sm"
                            variant="subtle"
                        >
                            {t('naviConnect.matchBox.changeCover')}
                        </Button>
                    )}
                    {commit === 'cover-only' && !coversOpen && (
                        <Text data-match-new-cover="" size="sm">
                            {t('naviConnect.matchBox.newCover')}
                        </Text>
                    )}
                </div>

                <TuckedFold
                    gap="var(--theme-spacing-sm)"
                    name="match-paste"
                    open={pasteShown}
                    revealed={pasteAsked ? 'asked' : ''}
                >
                    <TextInput
                        disabled={busy}
                        error={
                            pasted.trim() && !parsed
                                ? 'Not a MusicBrainz release id or address'
                                : null
                        }
                        label="Paste a release MBID or musicbrainz.org/release/… address"
                        onChange={(event) => paste(event.currentTarget.value)}
                        ref={pasteRef}
                        value={pasted}
                    />
                </TuckedFold>

                <TuckedFold
                    gap="var(--theme-spacing-sm)"
                    name="match-covers"
                    open={coversOpen}
                    revealed={
                        coversOpen && covers.data ? (commit === 'cover-only' ? 'save' : 'read') : ''
                    }
                >
                    <Stack gap="sm">
                        {covers.isFetching && !covers.data && (
                            <Text isMuted size="sm">
                                Looking for covers on the Cover Art Archive…
                            </Text>
                        )}
                        {coverFailure && (
                            <FailedLine
                                message={coverFailure.message}
                                onRetry={
                                    coverFailure.kind === 'retry'
                                        ? () => void covers.refetch()
                                        : undefined
                                }
                            />
                        )}
                        {coverList && coverList.length === 0 && (
                            <Text isMuted size="sm">
                                The Cover Art Archive has no covers for this release. The current
                                cover stays.
                            </Text>
                        )}
                        {coverList && coverList.length > 0 && (
                            <AlbumMatchCovers
                                chosen={coverUrl}
                                covers={coverList}
                                disabled={busy}
                                onChoose={chooseCover}
                            />
                        )}
                        {commit === 'cover-only' && (
                            <Group gap="sm">
                                <Button
                                    data-match-save-cover=""
                                    disabled={busy}
                                    loading={busy}
                                    onClick={() => void saveCoverOnly()}
                                    size="compact-sm"
                                    variant="filled"
                                >
                                    Save this cover
                                </Button>
                                <Text isMuted size="sm">
                                    No file would change. Only the cover is saved; the release
                                    stays.
                                </Text>
                            </Group>
                        )}
                        {coverSaved && (
                            <Group gap="sm">
                                <Text role="status" size="sm">
                                    {t('naviConnect.matchBox.coverSaved')}
                                </Text>
                                {undoButton}
                            </Group>
                        )}
                        {failedAt('cover', () => void saveCoverOnly())}
                    </Stack>
                </TuckedFold>
            </Stack>
        </div>
    );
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
    kind: MatchJobKind;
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
            {phase === 'gone' && <FailedLine message="lb-bot no longer has this change." />}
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
