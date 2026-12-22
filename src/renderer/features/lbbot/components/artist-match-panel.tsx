import { RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './artist-match-panel.module.css';

import { allows } from '/@/renderer/features/hub/utils/hub-roles';
import { firstRows } from '/@/renderer/features/lbbot/album-match-rules';
import { ArtistMergeBlock } from '/@/renderer/features/lbbot/components/artist-merge-block';
import { FailedLine } from '/@/renderer/features/lbbot/components/job-failures';
import {
    useArtistOverrideActions,
    useArtistOverrideKind,
    useLbBotArtistSearch,
    useLbBotAvailable,
    useOverrideControls,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';
import {
    describeOverrideFailure,
    parseMbidInput,
} from '/@/renderer/features/lbbot/utils/artist-override';
import { readState } from '/@/renderer/features/listening/listening-logic';
import { TuckedFold, useMountedRef } from '/@/renderer/features/page-box/page-box';
import { useHubRoles } from '/@/renderer/store/hub.store';
import { Badge } from '/@/shared/components/badge/badge';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Stack } from '/@/shared/components/stack/stack';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';
import { useDebouncedValue } from '/@/shared/hooks/use-debounced-value';
import { LbBotArtistCandidate, LbBotResult } from '/@/shared/types/lbbot-types';

interface ArtistMatchPanelProps {
    /** The MBID in force now — the override if there is one, else the tag. */
    currentMbid: null | string | undefined;
    /** The artist page's scan follow; null from Library Matches (see
     *  `useArtistOverrideActions`). */
    indexArtist: ((mbid: string, name: string) => Promise<boolean>) | null;
    name: string;
    ndId: string;
    /** lb-bot has taken a choice: the box or the row's fold closes. */
    onDone: () => void;
    /** The search field, where the cursor goes when the panel opens. */
    searchRef?: RefObject<HTMLInputElement | null>;
    tagMbid: null | string | undefined;
}

/**
 * Pick the right MusicBrainz artist for a library artist whose Navidrome tag is
 * missing or wrong (I-019): in a box on the discography page, and inside its row on
 * Library Matches.
 *
 * Candidates are lb-bot's own MusicBrainz artist search, shown as they come — a
 * row is NEVER dropped because its name matches (or does not match) the library
 * artist: "Pink" and "Pink Floyd" are different people and the whole point is
 * that the user, not a string compare, decides. A pasted MBID or
 * `musicbrainz.org/artist/<uuid>` URL is the escape hatch for an artist the
 * search ranks badly. The write is lb-bot's: it validates the id against
 * MusicBrainz, stores it, and starts the scan; a refusal is shown here in place.
 *
 * Every sentence about the search comes from what was read: "No MusicBrainz
 * artists found" only from a 200 with no candidates, an error line (lb-bot's own
 * text, with Retry unless permanent) when the search failed.
 */
export const ArtistMatchPanel = ({
    currentMbid,
    indexArtist,
    name,
    ndId,
    onDone,
    searchRef,
    tagMbid,
}: ArtistMatchPanelProps) => {
    const { t } = useTranslation();
    const [term, setTerm] = useState(name);
    const [debounced] = useDebouncedValue(term, 500);
    const [pasteShown, setPasteShown] = useState(false);
    const [pasted, setPasted] = useState('');
    const pasteRef = useRef<HTMLInputElement>(null);
    useEffect(() => {
        if (pasteShown) pasteRef.current?.focus({ preventScroll: true });
    }, [pasteShown]);
    // "Show all" is for one search's answer: another term starts from the first few again.
    const [showAllFor, setShowAllFor] = useState<null | string>(null);
    const available = useLbBotAvailable();
    const controls = useOverrideControls();
    // Worbus P2 (review M6): a demotion while this is open hides the controls; say why.
    const roles = useHubRoles();
    const search = useLbBotArtistSearch(debounced ?? '');
    const kind = useArtistOverrideKind(ndId, tagMbid);
    const { failure, pending, remove, set } = useArtistOverrideActions(ndId, indexArtist);

    const parsed = parseMbidInput(pasted);
    const overridden = kind === 'override' || kind === 'override-same';
    const canWrite = available && controls;

    const mounted = useMountedRef();
    const settled = (result: LbBotResult<unknown>) => {
        if (!mounted.current) {
            // Said elsewhere, so it names the artist.
            if (!result.ok) {
                toast.error({ message: `${name}: ${describeOverrideFailure(result).message}` });
            }
        } else if (result.ok) {
            onDone();
        }
    };

    const choose = async (mbid: string) => settled(await set(mbid, name));

    const handleRemove = async () => settled(await remove(tagMbid, name));

    const candidates: LbBotArtistCandidate[] = search.data ?? [];
    const shown = firstRows(
        candidates,
        showAllFor !== null && showAllFor === (debounced ?? ''),
        (candidate) => candidate.mbid === currentMbid,
    );
    const typed = (debounced ?? '').trim().length > 0;
    const settledTerm = typed && (debounced ?? '').trim() === term.trim();
    const reading = readState({
        available,
        error: search.error
            ? {
                  message: search.error.message,
                  status: (search.error as { status?: number }).status ?? 0,
              }
            : null,
        fetching: search.isFetching,
        hasData: search.data !== undefined,
        rowCount: candidates.length,
        supported: controls,
    });

    return (
        <Stack gap="sm">
            <Text isMuted size="sm">
                {overridden
                    ? 'You set this match. Choose another if it is the wrong one.'
                    : tagMbid
                      ? 'Navidrome has a MusicBrainz id for this artist. Choose another if it is the wrong one.'
                      : 'Navidrome has no MusicBrainz id for this artist. Choose who they are on MusicBrainz.'}
            </Text>
            {(!available || !controls) && (
                <Text isMuted size="sm">
                    {!available
                        ? 'lb-bot is not reachable, so nothing can be searched or changed right now.'
                        : !allows(roles, 'artistMatch')
                          ? 'Only an admin of this server can change this.'
                          : 'This lb-bot is older and cannot store overrides yet.'}
                </Text>
            )}
            <TextInput
                label="Search MusicBrainz"
                onChange={(event) => setTerm(event.currentTarget.value)}
                ref={searchRef}
                value={term}
            />
            <div>
                {!typed && available && (
                    <Text isMuted size="sm">
                        Type an artist name to search MusicBrainz.
                    </Text>
                )}
                {typed && reading.kind === 'reading' && candidates.length === 0 && (
                    <Text isMuted size="sm">
                        Searching…
                    </Text>
                )}
                {typed && reading.kind === 'failed' && (
                    <FailedLine
                        message={reading.text}
                        onRetry={reading.permanent ? undefined : () => void search.refetch()}
                        retryLabel="Retry"
                    />
                )}
                {typed && settledTerm && reading.kind === 'empty' && (
                    <Text isMuted size="sm">
                        No MusicBrainz artists found for that search.
                    </Text>
                )}
                {shown.map((candidate) => {
                    const current = candidate.mbid === currentMbid;
                    const detail = [candidate.type, candidate.country].filter(Boolean).join(' · ');
                    return (
                        <div className={styles.candidate} key={candidate.mbid}>
                            <Stack gap={0}>
                                <Group gap="xs" wrap="nowrap">
                                    <Text className={styles.name} fw={600} size="sm">
                                        {candidate.name}
                                    </Text>
                                    {current && (
                                        <Badge size="xs" variant="filled">
                                            Current
                                        </Badge>
                                    )}
                                </Group>
                                <Text isMuted size="xs">
                                    {[candidate.disambiguation, detail]
                                        .filter(Boolean)
                                        .join(' · ') || 'No further detail'}
                                    {candidate.score > 0 ? ` · match ${candidate.score}` : ''}
                                </Text>
                            </Stack>
                            <Button
                                disabled={pending || current || !canWrite}
                                onClick={() => void choose(candidate.mbid)}
                                size="compact-sm"
                                variant="default"
                            >
                                Use this artist
                            </Button>
                        </div>
                    );
                })}
            </div>
            <Group gap="xs">
                {candidates.length > shown.length && (
                    <Button
                        data-artist-show-all=""
                        onClick={() => setShowAllFor(debounced ?? '')}
                        size="compact-sm"
                        variant="subtle"
                    >
                        {t('naviConnect.matchBox.showAll', { count: candidates.length })}
                    </Button>
                )}
                <Button
                    aria-expanded={pasteShown}
                    data-artist-paste=""
                    onClick={() => setPasteShown((value) => !value)}
                    size="compact-sm"
                    variant="subtle"
                >
                    {t('naviConnect.matchBox.pasteId')}
                </Button>
            </Group>
            <TuckedFold
                gap="var(--theme-spacing-sm)"
                name="artist-paste"
                open={pasteShown}
                revealed={pasteShown ? 'open' : ''}
            >
                <Group align="flex-end" gap="xs" wrap="nowrap">
                    <TextInput
                        error={
                            pasted.trim() && !parsed ? 'Not a MusicBrainz artist id or URL' : null
                        }
                        label="Paste an MBID or musicbrainz.org artist URL"
                        onChange={(event) => setPasted(event.currentTarget.value)}
                        ref={pasteRef}
                        style={{ flex: 1 }}
                        value={pasted}
                    />
                    <Button
                        disabled={pending || !parsed || parsed === currentMbid || !canWrite}
                        loading={pending}
                        onClick={() => parsed && void choose(parsed)}
                        variant="filled"
                    >
                        Use this id
                    </Button>
                </Group>
            </TuckedFold>
            {failure && <FailedLine message={failure.message} />}
            {overridden && (
                <Group gap="sm">
                    <Text isMuted size="xs">
                        {tagMbid
                            ? 'Removing the override goes back to the id in Navidrome.'
                            : 'Removing the override leaves this artist with no MusicBrainz id.'}
                    </Text>
                    <Button
                        disabled={pending || !canWrite}
                        onClick={() => void handleRemove()}
                        size="compact-sm"
                        variant="subtle"
                    >
                        Remove override
                    </Button>
                </Group>
            )}
            {/* Last: two spellings sharing this id is another thing to fix, one folded line. */}
            <ArtistMergeBlock ndId={ndId} />
        </Stack>
    );
};
