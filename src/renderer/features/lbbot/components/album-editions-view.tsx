import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './gap-box.module.css';

import {
    editionWords,
    orderEditions,
    pasteOpen,
    shownEditions,
} from '/@/renderer/features/lbbot/album-match-rules';
import { AlbumChanged } from '/@/renderer/features/lbbot/components/album-changed';
import { AlbumMatchCovers } from '/@/renderer/features/lbbot/components/album-match-covers';
import { AlbumMatchPreview } from '/@/renderer/features/lbbot/components/album-match-preview';
import {
    type EditionCard,
    EditionCards,
    EditionCardsSkeleton,
} from '/@/renderer/features/lbbot/components/edition-cards';
import { FailedLine } from '/@/renderer/features/lbbot/components/job-failures';
import { type AlbumChange } from '/@/renderer/features/lbbot/hooks/use-album-change';
import {
    applyAlbumOverride,
    useAlbumPreview,
    useLbBotAlbumReleases,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';
import {
    canTryAgain,
    commitSentence,
    coverQuery,
    describeAlbumFailure,
    editionRows,
    extractReleaseMbid,
    forceAllowed,
    PendingConfirm,
    poorMatchSentence,
    releaseUrl,
    summarizePreview,
    tagLineFor,
} from '/@/renderer/features/lbbot/utils/album-override';
import { TuckedFold } from '/@/renderer/features/page-box/page-box';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Stack } from '/@/shared/components/stack/stack';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { Text } from '/@/shared/components/text/text';
import { Album } from '/@/shared/types/domain-types';
import { LbBotAlbumState } from '/@/shared/types/lbbot-types';

/**
 * "Fix match": which MusicBrainz release an owned album is. Picking one compares the files with it at
 * once; Apply sits under that release, and that release's covers under Apply, there without asking. The
 * file by file list and the paste field are folded. The one fixed sentence before apply is
 * {@link commitSentence}.
 */
export const AlbumEditionsView = ({
    album,
    change,
    state,
}: {
    album: Album;
    change: AlbumChange;
    state: LbBotAlbumState;
}) => {
    const { t } = useTranslation();
    const albumId = album.id;
    const { busy, failure, lookup, lookupDeclined, needsLookup, rgid } = change;

    const editions = useLbBotAlbumReleases(rgid || null);
    const editionsFailed = !!rgid && !editions.isFetching && editions.data === null;
    const files = state.tracks.length;
    const rows = useMemo(
        () => orderEditions(editionRows(editions.data?.variants ?? [], state.releaseMbid), files),
        [editions.data, files, state.releaseMbid],
    );

    const [picked, setPicked] = useState<null | string>(null);
    const [showAll, setShowAll] = useState(false);
    const [pasted, setPasted] = useState('');
    const [pasteAsked, setPasteAsked] = useState(false);
    const [pasteShown, setPasteShown] = useState(false);
    const [coverUrl, setCoverUrl] = useState('');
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

    const preview = useAlbumPreview(albumId, picked);
    const previewData = preview.data?.ok ? preview.data.data : null;
    const previewFailure =
        preview.data && !preview.data.ok ? describeAlbumFailure(preview.data) : null;
    const summary = previewData ? summarizePreview(previewData) : null;
    // The pasted release's own name, kept for its card while another one is picked.
    const pastedRead = useAlbumPreview(albumId, ownCard).data;
    const pastedRelease = pastedRead?.ok ? pastedRead.data?.release : undefined;

    // X8: a release that is not one of the listed editions (a pasted id) is asked
    // for by its own id alone; the album's old release group is not its group.
    const coverAsk = coverQuery({
        current: state.releaseMbid,
        listed: new Set(rows.map((edition) => edition.releaseMbid)),
        picked,
        rgid,
    });

    /** Another release: a cover, an error and a poor_match question belonged to the one before. */
    const pick = (releaseMbid: null | string) => {
        if (releaseMbid === picked) return;
        setPicked(releaseMbid);
        setCoverUrl('');
        change.setFailure(null);
        setConfirm(null);
    };

    /** A pasted id or address that reads as one is compared at once. */
    const paste = (text: string) => {
        const next = extractReleaseMbid(text);
        setPasted(text);
        if (next) pick(next);
        else if (picked && picked === ownCard) pick(null);
    };

    // A confirmation only counts for the release it was asked about.
    const pending = forceAllowed(confirm, picked ?? '') ? confirm : null;

    // The cover alone is Change cover's: here a cover goes with a release that changes files.
    const canApply = !!pending || (summary?.changing ?? 0) > 0;

    const apply = async (wantForce: boolean) => {
        if (!picked) return;
        const force = wantForce && forceAllowed(confirm, picked);
        change.setBusy(true);
        change.setFailure(null);
        const result = await applyAlbumOverride({
            albumId,
            coverUrl: coverUrl || undefined,
            force,
            releaseMbid: picked,
        });
        change.setBusy(false);
        if (!result.ok || !result.data) {
            const found = describeAlbumFailure(result);
            if (
                found.kind === 'poor_match' &&
                found.matched !== undefined &&
                found.total !== undefined
            ) {
                if (change.shown()) {
                    setConfirm({ matched: found.matched, releaseMbid: picked, total: found.total });
                } else {
                    // The question has nowhere to be answered: only what it is about.
                    change.refused(
                        'apply',
                        found,
                        found.message.slice(0, found.message.lastIndexOf('. ') + 1),
                    );
                }
            } else {
                setConfirm(null);
                change.refused('apply', found);
            }
            return;
        }
        setConfirm(null);
        change.follow('apply', result.data.id, result.data.state, null);
    };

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
                    {canApply && (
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
                    {failure?.at === 'apply' && (
                        <FailedLine
                            message={failure.message}
                            onRetry={
                                failure.kind === 'retry' ? () => void apply(!!pending) : undefined
                            }
                        />
                    )}
                    {canApply && (
                        <AlbumMatchCovers
                            album={album}
                            chosen={coverUrl}
                            disabled={busy}
                            onChoose={setCoverUrl}
                            releaseMbid={coverAsk.releaseMbid}
                            rgid={coverAsk.rgid}
                        />
                    )}
                </>
            )}
        </Stack>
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
                <AlbumChanged change={change} />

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
            </Stack>
        </div>
    );
};
