import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import styles from './get-artist-box.module.css';

import {
    addedSentence,
    GET_ARTIST_MAX,
    getArtistSelection,
    getArtistSlot,
    heldOffer,
    offerCounts,
    slotLeaving,
    toggleChoice,
} from '/@/renderer/features/discography/artist-selection';
import { type DiscographyItem } from '/@/renderer/features/discography/discography-model';
import { getArtistRuns, waitForKey } from '/@/renderer/features/lbbot/get-artist-runs';
import {
    useHubSupports,
    useLbBotAvailable,
    useLbBotWishlist,
    useWishlistActions,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { GROW_MS } from '/@/renderer/features/motion/grow';
import { HoldWhile } from '/@/renderer/features/motion/hold-while';
import {
    openerOf,
    PageBox,
    TuckedFold,
    useDrawnWhileFolding,
    usePageBoxOpen,
} from '/@/renderer/features/page-box/page-box';
import { pageBoxes, pageBoxKey } from '/@/renderer/features/page-box/page-boxes';
import { AppRoute } from '/@/renderer/router/routes';
import { Button } from '/@/shared/components/button/button';
import { Checkbox } from '/@/shared/components/checkbox/checkbox';
import { Group } from '/@/shared/components/group/group';
import { Progress } from '/@/shared/components/progress/progress';
import { Stack } from '/@/shared/components/stack/stack';
import { Text } from '/@/shared/components/text/text';
import { iso } from '/@/shared/utils/bidi';

/** The artist's missing releases that are not on the wishlist yet; none until both are read. */
const useOffered = (items: DiscographyItem[]) => {
    const query = useLbBotWishlist();
    const wishlist = query.data;
    const offered = useMemo(() => {
        if (!wishlist) return [];
        return getArtistSelection(
            items,
            GET_ARTIST_MAX,
            new Set(wishlist.entries.map((e) => e.rgid)),
        ).items;
    }, [items, wishlist]);
    return { isLoading: query.isLoading, offered };
};

/**
 * Discovery stage 2: "Get this artist", under the hero of both artist pages. One line says what the
 * button adds (the albums, at most twenty; the rest are ticked under Choose), Add puts them on the
 * wishlist one at a time in that same line, and it ends with one sentence (added, failed, already
 * listed), never a toast per album.
 *
 * The run lives in `getArtistRuns`, not here: closing the box or leaving the page mid-run neither
 * stops it nor loses its sentence, and no second run starts while one is going. The box and its run
 * go by the page's route id; two artists of one name are two boxes.
 */
export const GetArtistBox = ({
    artistName,
    items,
    routeId,
}: {
    artistName: string;
    items: DiscographyItem[];
    routeId: string;
}) => {
    const { t } = useTranslation();
    const key = pageBoxKey('getArtist', routeId);
    const open = usePageBoxOpen(key);
    const run = useSyncExternalStore(getArtistRuns.subscribe, () => getArtistRuns.get(routeId));
    const { offered } = useOffered(items);
    // The list the box opened with: the wishlist is read again after each add, and must not take
    // the rows (or the box) away under the run.
    const [held, setHeld] = useState<DiscographyItem[] | null>(null);
    const offer = heldOffer(held, offered, open);
    if (offer !== held) setHeld(offer);
    return (
        <PageBox
            boxKey={key}
            // A finished run's sentence goes with the box; a running one shows again on opening.
            onClose={() => getArtistRuns.clearIfDone(routeId)}
            stage={run ? 'run' : 'offer'}
            title={t('naviConnect.getArtist.title', { name: iso(artistName) })}
        >
            <HoldWhile hold={!open}>
                <GetArtistBody
                    artistName={artistName}
                    key={offer ? 'offer' : 'none'}
                    offer={offer}
                    routeId={routeId}
                />
            </HoldWhile>
        </PageBox>
    );
};

const NOTHING_OFFERED: DiscographyItem[] = [];

const GetArtistBody = ({
    artistName,
    offer,
    routeId,
}: {
    artistName: string;
    offer: DiscographyItem[] | null;
    routeId: string;
}) => {
    const { t } = useTranslation();
    const { addMany } = useWishlistActions();
    const items = offer ?? NOTHING_OFFERED;
    const [checked, setChecked] = useState<Set<string>>(() => getArtistSelection(items).checked);
    const counts = offerCounts(items, checked);
    const firstOther = items.findIndex((item) => item.kind !== 'album');
    const noAlbums = firstOther === 0;
    // Nothing is ticked when no album is missing, so the list is the first thing to do.
    const [choosing, setChoosing] = useState(noAlbums);

    const run = useSyncExternalStore(getArtistRuns.subscribe, () => getArtistRuns.get(routeId));
    const elsewhere = useSyncExternalStore(
        getArtistRuns.subscribe,
        () => getArtistRuns.busy() && run === null,
    );
    const waitingFor = useSyncExternalStore(getArtistRuns.subscribe, () =>
        run === null ? getArtistRuns.busyLabel() : null,
    );
    const running = run !== null && run.result === null;
    const listOpen = choosing && run === null;
    // Drawn when asked for: hundreds of boxes behind a closed fold made the box slow to open.
    const listDrawn = useDrawnWhileFolding(listOpen);

    const add = async () => {
        const chosen = items.filter((item) => checked.has(item.key));
        if (!getArtistRuns.start(routeId, chosen.length, artistName)) return;
        const { added, failed, listed } = await addMany(
            chosen.map((item) => ({ artist: artistName, rgid: item.rgid, title: item.title })),
            (done, total) => getArtistRuns.progress(routeId, done, total),
        );
        getArtistRuns.finish(routeId, addedSentence(added, failed, listed), added);
    };

    const offerLine = (): string => {
        if (items.length === 0) return t('naviConnect.getArtist.nothing');
        const albums =
            counts.albums > 0
                ? t('naviConnect.getArtist.pickedAlbums', { count: counts.albums })
                : '';
        const others =
            counts.others > 0
                ? t('naviConnect.getArtist.pickedOthers', { count: counts.others })
                : '';
        const picked =
            albums && others
                ? t('naviConnect.getArtist.pickedBoth', { albums, others })
                : albums || others;
        if (picked) {
            return t('naviConnect.getArtist.ofMissing', { count: counts.missing, picked });
        }
        return t(noAlbums ? 'naviConnect.getArtist.noAlbums' : 'naviConnect.getArtist.nonePicked', {
            count: counts.missing,
        });
    };
    const line = running
        ? t('naviConnect.getArtist.adding', { done: run.done, total: run.total })
        : (run?.result ?? offerLine());

    return (
        <Stack gap="sm">
            <p className={styles.line}>
                {/* One line for the offer, the progress and the result, so a screen reader hears
                    each as it is written. */}
                <span
                    aria-live="polite"
                    data-get-artist-line={run === null ? 'offer' : running ? 'running' : 'result'}
                    role="status"
                >
                    {line}
                </span>
                {run === null && items.length > 0 && (
                    <span className={styles.explain}> {t('naviConnect.getArtist.explain')}</span>
                )}
            </p>
            {running && <Progress value={(100 * run.done) / Math.max(1, run.total)} />}
            {elsewhere && (
                <Text data-get-artist-wait="" isMuted size="sm">
                    {t(waitForKey(waitingFor), { artist: iso(waitingFor || '') })}
                </Text>
            )}
            {run !== null && run.added > 0 && (
                <Group gap="sm">
                    <Button
                        component={Link}
                        data-get-artist-wishlist=""
                        size="compact-sm"
                        to={AppRoute.WISHLIST}
                        variant="default"
                    >
                        {t('naviConnect.messages.openWishlist')}
                    </Button>
                </Group>
            )}
            {run === null && items.length > 0 && (
                <Group gap="sm">
                    <Button
                        data-get-artist-add=""
                        disabled={checked.size === 0 || elsewhere}
                        onClick={() => void add()}
                        size="compact-sm"
                        variant="filled"
                    >
                        {t('naviConnect.getArtist.add', { count: checked.size })}
                    </Button>
                    <Button
                        aria-expanded={choosing}
                        data-get-artist-choose=""
                        onClick={() => setChoosing((value) => !value)}
                        size="compact-sm"
                        variant="subtle"
                    >
                        {t('naviConnect.getArtist.choose')}
                    </Button>
                </Group>
            )}
            <TuckedFold gap="var(--theme-spacing-sm)" name="get-artist-list" open={listOpen}>
                {listDrawn && (
                    <>
                        <Text isMuted size="sm">
                            {t('naviConnect.getArtist.chosen', {
                                count: checked.size,
                                max: GET_ARTIST_MAX,
                            })}
                        </Text>
                        <div className={styles.list}>
                            {items.map((item, index) => {
                                const on = checked.has(item.key);
                                const heading =
                                    index === firstOther
                                        ? t('naviConnect.getArtist.other')
                                        : index === 0
                                          ? t('naviConnect.discography.kind.album')
                                          : '';
                                return [
                                    heading && (
                                        <p className={styles.label} key={`${item.key}-heading`}>
                                            {heading}
                                        </p>
                                    ),
                                    <Checkbox
                                        checked={on}
                                        data-get-artist-item={item.rgid}
                                        description={item.year ? String(item.year) : undefined}
                                        // At most twenty: a box left unchecked waits for a place.
                                        disabled={!on && checked.size >= GET_ARTIST_MAX}
                                        key={item.key}
                                        label={item.title}
                                        onChange={() =>
                                            setChecked((prev) => toggleChoice(prev, item.key))
                                        }
                                    />,
                                ];
                            })}
                        </div>
                    </>
                )}
            </TuckedFold>
        </Stack>
    );
};

/**
 * The page's "Get this artist": `slot` is `absent` without lb-bot or the wishlist route,
 * `reserved` (its place kept, unseen) until the wishlist and the discography offer something, and
 * `shown` then (Ruling 11: a late answer moves nothing). `toggle` opens the box under the hero, or
 * closes it when it is open.
 */
export const useGetArtist = (
    routeId: string,
    items: DiscographyItem[],
    // B-504: the discography is still being read (so a late answer fills the kept place).
    discographyLoading = true,
) => {
    const available = useLbBotAvailable();
    const supported = useHubSupports('GET /lb/wishlist');
    const { isLoading, offered } = useOffered(items);
    const slot = getArtistSlot({
        available,
        loading: discographyLoading || isLoading,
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
    const key = pageBoxKey('getArtist', routeId);
    const isOpen = usePageBoxOpen(key);
    const toggle = () => {
        if (pageBoxes.isOpen(key)) pageBoxes.close(key);
        // B-502: the button that opened the box gets focus back when it closes.
        else pageBoxes.open(key, openerOf(document.activeElement));
    };
    return { isOpen, leaving: leaving && slot === 'absent', slot, toggle };
};

export const GetArtistButton = ({
    items,
    loading,
    routeId,
}: {
    items: DiscographyItem[];
    loading?: boolean;
    routeId: string;
}) => {
    const { t } = useTranslation();
    const { isOpen, slot, toggle } = useGetArtist(routeId, items, loading);
    if (slot === 'absent') return null;
    const reserved = slot === 'reserved';
    return (
        <Button
            aria-expanded={isOpen}
            aria-hidden={reserved || undefined}
            data-get-artist=""
            disabled={reserved}
            onClick={toggle}
            size="compact-sm"
            style={reserved ? { visibility: 'hidden' } : undefined}
            tabIndex={reserved ? -1 : undefined}
            variant="default"
        >
            {t('naviConnect.getArtist.button')}
        </Button>
    );
};
