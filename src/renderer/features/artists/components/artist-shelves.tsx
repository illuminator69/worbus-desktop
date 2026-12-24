import clsx from 'clsx';
import {
    CSSProperties,
    type KeyboardEvent,
    RefObject,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { generatePath, Link } from 'react-router';

import styles from './artist-shelves.module.css';

import { DataRow } from '/@/renderer/components/item-card/item-card';
import { useDefaultItemListControls } from '/@/renderer/components/item-list/helpers/item-list-controls';
import { useGridRows } from '/@/renderer/components/item-list/helpers/use-grid-rows';
import { ItemControls } from '/@/renderer/components/item-list/types';
import { SidewaysRow } from '/@/renderer/components/sideways-row/sideways-row';
import { useArtistChipStore } from '/@/renderer/features/discography/artist-chip.store';
import {
    chipRow,
    type DiscographyChip,
    discographyChips,
    discographyLine,
    holdOrder,
    kindLines,
    lbBotCanScan,
    missingCount,
} from '/@/renderer/features/discography/artist-shelves';
import {
    getItemsPerRow,
    TILE_BREAKPOINTS,
} from '/@/renderer/features/discography/components/discography';
import { ReleaseTile } from '/@/renderer/features/discography/components/release-tile';
import { RescanControl } from '/@/renderer/features/discography/components/rescan-control';
import { ScanBar } from '/@/renderer/features/discography/components/scan-bar';
import {
    type DiscographyItem,
    kindSettings,
} from '/@/renderer/features/discography/discography-model';
import { DEFAULT_VIEW, writeView } from '/@/renderer/features/discography/discography-view';
import {
    type ArtistScan,
    useArtistScan,
} from '/@/renderer/features/discography/hooks/use-artist-scan';
import { useDiscographyItems } from '/@/renderer/features/discography/hooks/use-discography-items';
import { type ReleaseKind } from '/@/renderer/features/discography/release-kind';
import {
    ARTIST_PAGE_VISIT_START,
    type ArtistPageLine,
    artistPageScan,
    artistPageVisit,
    knownBefore,
} from '/@/renderer/features/discography/scan-phase';
import { ArtistMatchBox } from '/@/renderer/features/lbbot/components/artist-match-box';
import { Fold } from '/@/renderer/features/motion/fold';
import { HoldWhile } from '/@/renderer/features/motion/hold-while';
import { type ArrivalProps, useArrival } from '/@/renderer/features/motion/use-arrival';
import { useFocusStaysInside } from '/@/renderer/features/page-box/page-box';
import { pageBoxKey } from '/@/renderer/features/page-box/page-boxes';
import { useContainerQuery } from '/@/renderer/hooks';
import { useEntryKey } from '/@/renderer/hooks/use-entry-key';
import { AppRoute } from '/@/renderer/router/routes';
import { useArtistReleaseTypeItems } from '/@/renderer/store/settings.store';
import { Button } from '/@/shared/components/button/button';
import chipStyles from '/@/shared/components/chip/chip.module.css';
import { Album, LibraryItem } from '/@/shared/types/domain-types';
import { ItemListKey } from '/@/shared/types/types';

interface ArtistShelvesProps {
    artistMbid?: null | string;
    artistName: string;
    ndId: string;
    owned: Album[];
    /** Navidrome's own MBID tag, for Fix match. */
    tagMbid?: null | string;
}

// The artist page binds Enter to "play the selection" app-wide; a chip keeps its own keys.
const keepKeys = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
};

/**
 * The owned artist page's releases (R10, B-219), as Spotify lays them out: one Discography header
 * with "Show all", a row of chips (Popular releases, then one per release kind the artist has in
 * Settings' order, kinds switched off left out, singles and EPs together) and ONE row of tiles that
 * the chip switches; then Appears on as its own row. The chip is kept per history entry. The page
 * mounts one row of tiles per row on screen (R2), never the whole discography.
 */
export const ArtistShelves = ({
    artistMbid,
    artistName,
    ndId,
    owned,
    tagMbid,
}: ArtistShelvesProps) => {
    const { t } = useTranslation();
    const { albumsById, discography, items, known } = useDiscographyItems({
        artistMbid,
        ndId,
        owned,
    });
    const scan = useArtistScan({
        artistMbid,
        artistName,
        discography,
        ndId,
        owned: owned.length > 0,
    });
    const releaseTypeItems = useArtistReleaseTypeItems();
    const rows = useGridRows(LibraryItem.ALBUM, ItemListKey.ALBUM);
    const controls = useDefaultItemListControls();
    const cq = useContainerQuery(TILE_BREAKPOINTS);
    const itemsPerRow = getItemsPerRow(cq);

    // B-315: an entry the router did not key gets one of its own.
    const entry = useEntryKey();
    const storedChip = useArtistChipStore((state) => state.chips[entry]);
    const storeChip = useArtistChipStore((state) => state.setChip);
    const [chosen, setChosen] = useState<string | undefined>(storedChip);
    // Written in an effect, and again under a new entry key (a replace keeps the page mounted).
    useEffect(() => {
        if (chosen) storeChip(entry, chosen);
    }, [chosen, entry, storeChip]);

    const { appearsOn, chips, missing } = useMemo(() => {
        const { disabled, order } = kindSettings(releaseTypeItems);
        return {
            appearsOn: kindLines(items, ['appears-on'], disabled, itemsPerRow)[0],
            chips: discographyChips(items, order, disabled),
            missing: missingCount(items, disabled),
        };
    }, [items, itemsPerRow, releaseTypeItems]);
    // A chip the artist no longer has (a rescan, a Settings change) falls back to the first.
    const selected = chips.find((chip) => chip.kind === chosen) ?? chips[0];
    const line = discographyLine(chips, lbBotCanScan(discography.data));
    // Ruling 11: Popular releases keeps the order it first drew in for this visit, so the
    // ListenBrainz answer arriving after paint (it reorders the missing albums) moves no tile on
    // screen; a new visit orders afresh. Every other chip's order does not depend on it.
    const popularPool = useMemo(
        () =>
            selected?.kind === 'popular'
                ? chipRow(items, selected, Number.MAX_SAFE_INTEGER).map((item) => item.key)
                : null,
        [items, selected],
    );
    const [heldPopular, setHeldPopular] = useState<null | string[]>(null);
    if (heldPopular === null && cq.isCalculated && popularPool && popularPool.length > 0) {
        setHeldPopular(popularPool);
    }
    const row = useMemo(() => {
        if (!selected) return [];
        if (selected.kind !== 'popular') return chipRow(items, selected, itemsPerRow);
        const pool = chipRow(items, selected, Number.MAX_SAFE_INTEGER);
        return holdOrder(heldPopular, pool).slice(0, itemsPerRow);
    }, [heldPopular, items, itemsPerRow, selected]);
    // The row arrives once per history entry (R4); Appears on appears with the page.
    const { propsFor } = useArrival(cq.isCalculated && row.length > 0);

    const discographyPath = generatePath(AppRoute.LIBRARY_ALBUM_ARTISTS_DETAIL_DISCOGRAPHY, {
        albumArtistId: ndId,
    });
    const kindPath = (kind: ReleaseKind) =>
        `${discographyPath}?${writeView({ ...DEFAULT_VIEW, type: kind }, new URLSearchParams())}`;
    // "Show all" opens the discography at the chip's kind; the discography filters one kind at a
    // time, so Popular releases, and Singles and EPs holding both, open it unfiltered.
    const showAllPath =
        selected && selected.kind !== 'popular' && selected.kinds.length === 1
            ? kindPath(selected.kinds[0])
            : discographyPath;
    const missingPath = `${discographyPath}?${writeView({ ...DEFAULT_VIEW, own: 'missing' }, new URLSearchParams())}`;

    // Stepped during render (it converges: the same input twice changes nothing).
    const [lastVisit, setVisit] = useState(ARTIST_PAGE_VISIT_START);
    const visit = artistPageVisit(lastVisit, {
        known,
        ndId,
        phase: scan.phase,
        unresolved: scan.unresolved,
    });
    if (
        visit.ndId !== lastVisit.ndId ||
        visit.firstScan !== lastVisit.firstScan ||
        visit.sawUnresolved !== lastVisit.sawUnresolved
    ) {
        setVisit(visit);
    }
    const page = artistPageScan({
        canMatch: scan.canMatch,
        justScanned: scan.justScanned,
        known: knownBefore(visit, known, scan.phase),
        // A failed read is no answer: nothing is said about an artist it says nothing of.
        phase: lbBotCanScan(discography.data) ? scan.phase : 'unavailable',
        scannable: scan.scannable,
        unresolved: scan.unresolved,
    });
    const showAllRef = useRef<HTMLAnchorElement>(null);

    const chipLabel = (chip: DiscographyChip) =>
        chip.kind === 'popular'
            ? t('page.albumArtistDetail.popularReleases')
            : chip.kind === 'singles-and-eps'
              ? t('page.albumArtistDetail.singlesAndEps')
              : t(`naviConnect.discography.kind.${chip.kind}`);

    const tileProps = { albumsById, artistMbid, artistName, controls, known, ndId, rows };

    return (
        <div className={styles.root} data-artist-shelves="" ref={cq.ref}>
            {cq.isCalculated && (
                <>
                    {line !== 'none' && (
                        <section className={styles.line} data-line="discography">
                            <div className={styles.head}>
                                <h2 className={styles.title}>
                                    {t('page.albumArtistDetail.discographyKicker')}
                                </h2>
                                <Link className={styles.link} ref={showAllRef} to={showAllPath}>
                                    {t('page.albumArtistDetail.showAll')}
                                </Link>
                            </div>
                            <ArtistScanFold
                                focusNext={showAllRef}
                                line={page.line}
                                match={page.fixMatch ? pageBoxKey('artistMatch', ndId) : null}
                                missing={missing}
                                missingPath={missingPath}
                                scan={scan}
                            />
                            <ArtistMatchBox
                                above
                                artistMbid={artistMbid}
                                artistName={artistName}
                                ndId={ndId}
                                scan={scan}
                                tagMbid={tagMbid}
                            />
                            {line === 'chips' && selected ? (
                                <>
                                    <SidewaysRow
                                        aria-label={t('page.albumArtistDetail.discographyKicker')}
                                        className={styles.chips}
                                        frameProps={{ className: styles.chipsFrame }}
                                        role="group"
                                        wheel="page"
                                    >
                                        {chips.map((chip) => (
                                            <button
                                                aria-pressed={chip.kind === selected.kind}
                                                className={clsx(chipStyles.chip, styles.chip)}
                                                data-chip={chip.kind}
                                                key={chip.kind}
                                                onClick={() => setChosen(chip.kind)}
                                                onKeyDown={keepKeys}
                                                type="button"
                                            >
                                                {chipLabel(chip)}
                                            </button>
                                        ))}
                                    </SidewaysRow>
                                    <Row itemsPerRow={itemsPerRow}>
                                        {row.map((item, index) => (
                                            <Slot
                                                {...tileProps}
                                                arrivalFor={propsFor}
                                                index={index}
                                                item={item}
                                                key={item.key}
                                            />
                                        ))}
                                    </Row>
                                </>
                            ) : (
                                <Fold name="artist-empty" open={page.line === null}>
                                    <p className={styles.empty}>
                                        {t('page.albumArtistDetail.discographyEmpty')}
                                    </p>
                                </Fold>
                            )}
                        </section>
                    )}
                    {appearsOn && (
                        <section className={styles.line} data-line="appears-on">
                            <div className={styles.head}>
                                <h2 className={styles.title}>
                                    {t('page.albumArtistDetail.appearsOn')}
                                </h2>
                                {appearsOn.more && (
                                    <Link className={styles.link} to={kindPath('appears-on')}>
                                        {t('page.albumArtistDetail.showAll')}
                                    </Link>
                                )}
                            </div>
                            <Row itemsPerRow={itemsPerRow}>
                                {appearsOn.items.map((item) => (
                                    <Tile {...tileProps} item={item} key={item.key} />
                                ))}
                            </Row>
                        </section>
                    )}
                </>
            )}
        </div>
    );
};

interface ArtistScanLineProps {
    line: ArtistPageLine;
    match: null | string;
    missing: number;
    missingPath: string;
    scan: ArtistScan;
}

/** The scan's line, folding in and out. `focusNext`: where focus goes when a pressed control goes. */
const ArtistScanFold = ({
    focusNext,
    ...props
}: ArtistScanLineProps & { focusNext: RefObject<HTMLElement | null> }) => {
    const ref = useRef<HTMLDivElement>(null);
    useFocusStaysInside(ref, focusNext);
    return (
        <div ref={ref}>
            <Fold name="artist-scan" open={props.line !== null}>
                <HoldWhile hold={props.line === null}>
                    <div className={styles.scan} onKeyDown={keepKeys}>
                        <ArtistScanLine {...props} />
                    </div>
                </HoldWhile>
            </Fold>
        </div>
    );
};

/** The scan, said where its gap shows (`artistPageScan`), in the discography page's own bar. */
const ArtistScanLine = ({ line, match, missing, missingPath, scan }: ArtistScanLineProps) => {
    const { t } = useTranslation();
    if (line === null) return null;
    if (line === 'notScanned') {
        return (
            <ScanBar
                line={t('naviConnect.discography.artistScan.notScanned')}
                match={null}
                scan={scan}
            />
        );
    }
    if (line === 'needsMatch') {
        return (
            <ScanBar
                control={null}
                line={t('naviConnect.discography.artistScan.needsMatch')}
                match={match}
                scan={scan}
            />
        );
    }
    if (line === 'scan') {
        // Retry once it has ended, for an artist that can be scanned.
        const retry = !scan.busy && scan.scannable;
        return (
            <ScanBar
                control={retry ? <RescanControl scan={scan} /> : null}
                match={match}
                scan={scan}
            />
        );
    }
    // What was found is counted once its rows are here, not from the ones before the scan.
    const counted = !scan.behind && scan.phase !== 'empty';
    const found =
        missing > 0
            ? t('naviConnect.discography.artistScan.missing', { count: missing })
            : t('naviConnect.discography.artistScan.nothingMissing');
    return (
        <ScanBar
            control={
                counted && missing > 0 ? (
                    <Button
                        component={Link}
                        data-show-missing=""
                        size="compact-sm"
                        to={missingPath}
                        variant="default"
                    >
                        {t('naviConnect.discography.artistScan.showThem')}
                    </Button>
                ) : scan.phase === 'empty' && !scan.behind ? (
                    // Its sentence says to scan again if that looks wrong.
                    <RescanControl scan={scan} />
                ) : null
            }
            line={counted ? found : scan.line}
            match={null}
            scan={scan}
        />
    );
};

/** The board's `.dg`, one row: a line never holds more tiles than fit across. */
const Row = ({ children, itemsPerRow }: { children: React.ReactNode; itemsPerRow: number }) => (
    <div className={styles.row} style={{ '--items-per-row': itemsPerRow } as CSSProperties}>
        {children}
    </div>
);

interface TileProps {
    albumsById: Map<string, Album>;
    arrival?: ArrivalProps;
    artistMbid?: null | string;
    artistName: string;
    controls: ItemControls;
    item: DiscographyItem;
    known: boolean;
    ndId: string;
    rows: DataRow[] | undefined;
}

const Tile = ({ albumsById, arrival, item, ndId, ...props }: TileProps) => (
    <ReleaseTile
        {...props}
        album={item.albumId ? albumsById.get(item.albumId) : undefined}
        arrival={arrival}
        item={item}
        ndArtistId={ndId}
    />
);

/** Fixes the arrival when the tile mounts, so a tile that stays through a resize does not replay it. */
const Slot = ({
    arrivalFor,
    index,
    ...props
}: Omit<TileProps, 'arrival'> & {
    arrivalFor: (index: number) => ArrivalProps | undefined;
    index: number;
}) => {
    const [arrival] = useState(() => arrivalFor(index));
    return <Tile {...props} arrival={arrival} />;
};
