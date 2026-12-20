import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import { LbModalLayout, lbModalSettings } from './lb-modal-layout';

import {
    addedSentence,
    GET_ARTIST_MAX,
    getArtistSelection,
    getArtistSlot,
    slotLeaving,
    toggleChoice,
} from '/@/renderer/features/discography/artist-selection';
import { type DiscographyItem } from '/@/renderer/features/discography/discography-model';
import { focusBack, getArtistRuns, waitForKey } from '/@/renderer/features/lbbot/get-artist-runs';
import {
    useHubSupports,
    useLbBotAvailable,
    useLbBotWishlist,
    useWishlistActions,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { GROW_MS } from '/@/renderer/features/motion/grow';
import { Button } from '/@/shared/components/button/button';
import { Checkbox } from '/@/shared/components/checkbox/checkbox';
import { Group } from '/@/shared/components/group/group';
import { closeModal, openModal } from '/@/shared/components/modal/modal';
import { Progress } from '/@/shared/components/progress/progress';
import { Stack } from '/@/shared/components/stack/stack';
import { Text } from '/@/shared/components/text/text';
import { iso } from '/@/shared/utils/bidi';

/**
 * Discovery stage 2: "Get this artist". The artist's missing albums, albums first, the first
 * twenty checked and at most twenty checkable; Add puts them on the wishlist one at a time and the
 * dialog ends with one sentence (added, failed, already listed), never a toast per album.
 *
 * The run lives in `getArtistRuns`, not in the dialog: closing the dialog mid-run neither stops it
 * nor loses its sentence, a reopen shows the running run, and no second run starts while one is
 * going (fix round, finding 2).
 */

interface GetArtistModalProps {
    artistName: string;
    /** The selection, fixed when the dialog opens: a rescan meanwhile does not move the list. */
    items: DiscographyItem[];
    modalId: string;
}

const GetArtistModal = ({ artistName, items, modalId }: GetArtistModalProps) => {
    const { t } = useTranslation();
    const { addMany } = useWishlistActions();
    const initial = useMemo(() => getArtistSelection(items).checked, [items]);
    const [checked, setChecked] = useState<Set<string>>(initial);
    const run = useSyncExternalStore(getArtistRuns.subscribe, () => getArtistRuns.get(modalId));
    const elsewhere = useSyncExternalStore(
        getArtistRuns.subscribe,
        () => getArtistRuns.busy() && run === null,
    );
    const waitingFor = useSyncExternalStore(getArtistRuns.subscribe, () =>
        run === null ? getArtistRuns.busyLabel() : null,
    );
    const running = run !== null && run.result === null;
    const ended = run !== null && run.result !== null;
    const firstOther = items.findIndex((item) => item.kind !== 'album');

    // The Add button goes when the run ends: focus moves to Close, inside the dialog.
    const closeRef = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        if (ended) closeRef.current?.focus();
    }, [ended]);

    const add = async () => {
        const chosen = items.filter((item) => checked.has(item.key));
        if (!getArtistRuns.start(modalId, chosen.length, artistName)) return;
        const { added, failed, listed } = await addMany(
            chosen.map((item) => ({ artist: artistName, rgid: item.rgid, title: item.title })),
            (done, total) => getArtistRuns.progress(modalId, done, total),
        );
        getArtistRuns.finish(modalId, addedSentence(added, failed, listed));
    };

    const footer = (
        <Stack gap="xs">
            {running && (
                <>
                    <Progress value={(100 * run.done) / Math.max(1, run.total)} />
                    <Text isMuted size="sm">
                        {t('naviConnect.getArtist.adding', { done: run.done, total: run.total })}
                    </Text>
                </>
            )}
            {elsewhere && (
                <Text data-get-artist-wait="" isMuted size="sm">
                    {t(waitForKey(waitingFor), { artist: iso(waitingFor || '') })}
                </Text>
            )}
            {/* Always mounted, so a screen reader hears the sentence when it is written. */}
            <div aria-live="polite" role="status">
                {ended && (
                    <Text data-get-artist-result="" size="sm">
                        {run.result}
                    </Text>
                )}
            </div>
            <Group justify="space-between">
                <Text isMuted size="sm">
                    {t('naviConnect.getArtist.chosen', {
                        count: checked.size,
                        max: GET_ARTIST_MAX,
                    })}
                </Text>
                <Group gap="xs">
                    <Button
                        // Not while the run is going: its sentence is the dialog's last word.
                        disabled={running}
                        onClick={() => closeModal(modalId)}
                        ref={closeRef}
                        variant={ended ? 'filled' : 'subtle'}
                    >
                        {t('common.close', { defaultValue: 'Close' })}
                    </Button>
                    {!ended && (
                        <Button
                            data-get-artist-add=""
                            disabled={checked.size === 0 || elsewhere}
                            loading={running}
                            onClick={() => void add()}
                            variant="filled"
                        >
                            {t('naviConnect.getArtist.add', { count: checked.size })}
                        </Button>
                    )}
                </Group>
            </Group>
        </Stack>
    );

    return (
        <LbModalLayout
            footer={footer}
            header={<Text size="sm">{t('naviConnect.getArtist.explain')}</Text>}
        >
            <Stack gap="xs">
                {items.map((item, index) => {
                    const on = checked.has(item.key);
                    return (
                        <div key={item.key}>
                            {index === 0 && item.kind === 'album' && (
                                <Text fw={600} size="sm">
                                    {t('naviConnect.discography.kind.album')}
                                </Text>
                            )}
                            {index === firstOther && (
                                <Text fw={600} mt="sm" size="sm">
                                    {t('naviConnect.getArtist.other')}
                                </Text>
                            )}
                            <Checkbox
                                checked={on}
                                data-get-artist-item={item.rgid}
                                description={item.year ? String(item.year) : undefined}
                                // At most twenty: a box left unchecked waits for a place.
                                disabled={
                                    running || ended || (!on && checked.size >= GET_ARTIST_MAX)
                                }
                                label={item.title}
                                mt="xs"
                                onChange={() => setChecked((prev) => toggleChoice(prev, item.key))}
                            />
                        </div>
                    );
                })}
            </Stack>
        </LbModalLayout>
    );
};

/**
 * The page's "Get this artist": `slot` is `absent` without lb-bot or the wishlist route,
 * `reserved` (its place kept, unseen) until the wishlist and the discography offer something, and
 * `shown` then (Ruling 11: a late answer moves nothing).
 */
export const useGetArtist = (
    artistName: string,
    items: DiscographyItem[],
    // B-504: the discography is still being read (so a late answer fills the kept place).
    discographyLoading = true,
) => {
    const { t } = useTranslation();
    const available = useLbBotAvailable();
    const supported = useHubSupports('GET /lb/wishlist');
    const wishlistQuery = useLbBotWishlist();
    const wishlist = wishlistQuery.data;
    const offered = useMemo(() => {
        if (!wishlist) return [];
        return getArtistSelection(
            items,
            GET_ARTIST_MAX,
            new Set(wishlist.entries.map((e) => e.rgid)),
        ).items;
    }, [items, wishlist]);
    const slot = getArtistSlot({
        available,
        loading: discographyLoading || wishlistQuery.isLoading,
        offered: offered.length,
        supported,
    });
    // B-504: reserved -> absent collapses over the fold's time (the follow button slides left).
    const [prevSlot, setPrevSlot] = useState(slot);
    const [leaving, setLeaving] = useState(false);
    if (slot !== prevSlot) {
        setPrevSlot(slot);
        setLeaving(
            slotLeaving(
                leaving,
                prevSlot,
                slot,
                window.matchMedia('(prefers-reduced-motion: reduce)').matches,
            ),
        );
    }
    useEffect(() => {
        if (!leaving) return undefined;
        const id = window.setTimeout(() => setLeaving(false), GROW_MS + 60);
        return () => window.clearTimeout(id);
    }, [leaving]);
    const open = () => {
        const modalId = `get-artist-${artistName}`;
        // B-502: the control that opened the dialog gets focus back when it closes.
        const opener =
            document.activeElement instanceof HTMLElement ? document.activeElement : null;
        openModal({
            ...lbModalSettings(
                t('naviConnect.getArtist.title', { name: iso(artistName) }),
                <GetArtistModal artistName={artistName} items={offered} modalId={modalId} />,
                'lg',
            ),
            closeOnClickOutside: false,
            modalId,
            // A finished run's sentence goes with the dialog; a running one stays to be reopened.
            onClose: () => {
                getArtistRuns.clearIfDone(modalId);
                // After Mantine's own focus return, which left focus on the app shell.
                window.setTimeout(() => focusBack(opener), 0);
            },
        });
    };
    return { leaving: leaving && slot === 'absent', open, slot };
};

export const GetArtistButton = ({
    artistName,
    items,
    loading,
}: {
    artistName: string;
    items: DiscographyItem[];
    loading?: boolean;
}) => {
    const { t } = useTranslation();
    const { open, slot } = useGetArtist(artistName, items, loading);
    if (slot === 'absent') return null;
    const reserved = slot === 'reserved';
    return (
        <Button
            aria-hidden={reserved || undefined}
            data-get-artist=""
            disabled={reserved}
            onClick={open}
            size="compact-sm"
            style={reserved ? { visibility: 'hidden' } : undefined}
            tabIndex={reserved ? -1 : undefined}
            variant="default"
        >
            {t('naviConnect.getArtist.button')}
        </Button>
    );
};
