import clsx from 'clsx';
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import styles from './quick-panel.module.css';

import arrival from '/@/renderer/features/motion/arrival.module.css';
import { Fold } from '/@/renderer/features/motion/fold';
import { GrowBox } from '/@/renderer/features/motion/grow-box';
import { HoldWhile } from '/@/renderer/features/motion/hold-while';
import { RowActions } from '/@/renderer/features/search/components/row-actions';
import { RowImage } from '/@/renderer/features/search/components/row-image';
import { optionId, PANEL_LISTBOX_ID } from '/@/renderer/features/search/model/panel-keys';
import { type PanelItem, type PanelModel } from '/@/renderer/features/search/model/panel-rows';
import { SEARCH_PANEL_ATTR } from '/@/renderer/features/search/model/search-focus';
import { BADGE_KEY, type Row } from '/@/renderer/features/search/model/search-model';
import { Icon } from '/@/shared/components/icon/icon';
import { type Song } from '/@/shared/types/domain-types';

export interface QuickPanelProps {
    anchor: HTMLElement | null;
    /** The library's own objects by row key: a song row plays from its data. */
    entities: Record<string, unknown>;
    highlighted: null | string;
    model: PanelModel;
    /** One of a row's four buttons acted: the panel closes (a modal or the player takes over). */
    onActed: () => void;
    onContextMenu: (event: React.MouseEvent<HTMLElement>, row: Row) => void;
    onHighlight: (key: string) => void;
    onOpenPage: () => void;
    onOpenRow: (row: Row) => void;
    onRetry: (which: 'albums' | 'artists' | 'both') => void;
    query: string;
    /** The pinned "Search by sound" row (Task D5). */
    soundSlot?: ReactNode;
}

const formatDuration = (ms: number): string => {
    const total = Math.round(ms / 1000);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

const PANEL_WIDTH = 560;
const PANEL_MAX_HEIGHT = 680;
const PANEL_MARGIN = 12;

export const QuickPanel = (props: QuickPanelProps) => {
    const { t } = useTranslation();
    const listRef = useRef<HTMLDivElement | null>(null);
    const panelRef = useRef<HTMLDivElement | null>(null);

    // The panel stays under the field when the window resizes or the field's own box changes
    // (the anchor's rect is read each render).
    const [, setResized] = useState(0);
    const { anchor } = props;
    useEffect(() => {
        const onResize = () => setResized((n) => n + 1);
        window.addEventListener('resize', onResize);
        const observer = anchor ? new ResizeObserver(onResize) : null;
        if (anchor) observer?.observe(anchor);
        return () => {
            window.removeEventListener('resize', onResize);
            observer?.disconnect();
        };
    }, [anchor]);

    // A highlight set by the pointer never scrolls the list under it; a still pointer whose row moved
    // (layout shift) does not move the highlight either (pointermove with no change of position).
    const pointerKey = useRef<null | string>(null);
    const lastPointer = useRef<null | { x: number; y: number }>(null);
    const onPointer = (key: string) => (event: React.PointerEvent) => {
        const last = lastPointer.current;
        lastPointer.current = { x: event.clientX, y: event.clientY };
        if (last && last.x === event.clientX && last.y === event.clientY) return;
        if (key !== props.highlighted) pointerKey.current = key;
        props.onHighlight(key);
    };

    // The highlighted row stays in view when the keyboard moved it.
    useEffect(() => {
        const byPointer = pointerKey.current === props.highlighted;
        pointerKey.current = null;
        if (!props.highlighted || byPointer) return;
        listRef.current
            ?.querySelector(`[data-key="${CSS.escape(props.highlighted)}"]`)
            ?.scrollIntoView({ block: 'nearest' });
    }, [props.highlighted]);

    if (!props.anchor) return null;
    const rect = props.anchor.getBoundingClientRect();
    const width = Math.min(PANEL_WIDTH, window.innerWidth - PANEL_MARGIN * 2);
    const left = Math.max(
        PANEL_MARGIN,
        Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - PANEL_MARGIN),
    );
    const top = rect.bottom + 6;
    const maxHeight = Math.min(PANEL_MAX_HEIGHT, window.innerHeight - top - PANEL_MARGIN);

    const label = (kind: Row['kind']) =>
        t(
            kind === 'artist'
                ? 'naviConnect.search.kindArtist'
                : kind === 'album'
                  ? 'naviConnect.search.kindAlbum'
                  : kind === 'song'
                    ? 'naviConnect.search.kindSong'
                    : 'naviConnect.search.kindPlaylist',
        );

    const footer = props.model.items.find((i) => i.kind === 'footer');
    const body = props.model.items.filter((i) => i.kind !== 'footer' && i.kind !== 'sound');
    // The outside section (its header, rows, placeholders and retry line) grows and closes as one box;
    // the library rows above it never animate their height.
    const outsideAt = body.findIndex((i) => i.kind === 'header' && i.label === 'outside');
    const libraryItems = outsideAt === -1 ? body : body.slice(0, outsideAt);
    const hasLibraryHeader = libraryItems.some((i) => i.kind === 'header');
    const outsideItems = outsideAt === -1 ? [] : body.slice(outsideAt);

    const renderItem = (item: PanelItem) => {
        switch (item.kind) {
            case 'header':
                return (
                    <div className={styles.header} key={item.key} role="presentation">
                        {item.label === 'inLibrary'
                            ? t('naviConnect.search.inLibrary')
                            : props.model.outsideHeader === 'alsoInLibrary'
                              ? t('naviConnect.search.alsoInLibrary')
                              : t('naviConnect.search.outside')}
                        {item.label === 'outside' && (
                            <span className={styles.headerNote}>
                                {t('naviConnect.search.musicBrainz')}
                            </span>
                        )}
                    </div>
                );
            case 'libraryFailed':
                return (
                    <div className={styles.note} key={item.key}>
                        {t('naviConnect.search.couldntLoadLibrary')}
                    </div>
                );
            case 'nothing':
                return (
                    <div className={styles.note} key={item.key}>
                        <span>
                            <Icon icon="search" size="sm" />{' '}
                            {t('naviConnect.search.nothing', {
                                query: props.query.trim(),
                            })}
                        </span>
                    </div>
                );
            case 'nothingInLibrary':
                return (
                    <div className={styles.note} key={item.key}>
                        {t('naviConnect.search.nothingInLibrary', {
                            query: props.query.trim(),
                        })}
                    </div>
                );
            case 'placeholder':
                return (
                    <div aria-hidden className={styles.placeholder} key={item.key}>
                        <div className={styles.phImage} />
                        <div className={styles.phLine} />
                        <span />
                    </div>
                );
            case 'retry':
                return (
                    <div
                        aria-selected={props.highlighted === item.key}
                        className={styles.retry}
                        data-highlighted={props.highlighted === item.key}
                        data-key={item.key}
                        id={optionId(item.key)}
                        key={item.key}
                        onClick={() => props.onRetry(item.which)}
                        onPointerMove={onPointer(item.key)}
                        role="option"
                    >
                        <span>
                            <Icon icon="info" size="sm" />{' '}
                            {t(
                                item.which === 'both'
                                    ? 'naviConnect.search.couldntReach'
                                    : item.which === 'albums'
                                      ? 'naviConnect.search.couldntLoadAlbums'
                                      : 'naviConnect.search.couldntLoadArtists',
                            )}
                        </span>
                        <button className={styles.retryButton} tabIndex={-1} type="button">
                            {t('naviConnect.search.retry')}
                        </button>
                    </div>
                );
            case 'row': {
                const row = item.row;
                return (
                    <div
                        aria-selected={props.highlighted === item.key}
                        className={`${styles.row} ${row.badge || row.imageUrl ? arrival.arrive : ''}`}
                        data-highlighted={props.highlighted === item.key}
                        data-key={item.key}
                        id={optionId(item.key)}
                        key={item.key}
                        onClick={() => props.onOpenRow(row)}
                        onContextMenu={(e) => props.onContextMenu(e, row)}
                        onPointerMove={onPointer(item.key)}
                        role="option"
                    >
                        <div className={styles.image} data-round={row.kind === 'artist'}>
                            <RowImage row={row} size={40} />
                        </div>
                        <div className={styles.text}>
                            <span className={styles.title}>{row.title}</span>
                            <span className={styles.sub}>
                                {[label(row.kind), row.subtitle].filter(Boolean).join(' · ')}
                            </span>
                        </div>
                        <div className={styles.end}>
                            {row.badge ? (
                                <span className={clsx(styles.badge, styles.endTail)}>
                                    {t(BADGE_KEY[row.badge])}
                                </span>
                            ) : (
                                <span className={clsx(styles.tail, styles.endTail)}>
                                    {row.durationMs ? formatDuration(row.durationMs) : ''}
                                </span>
                            )}
                            <RowActions
                                className={styles.actions}
                                onActed={props.onActed}
                                query={props.query}
                                row={row}
                                song={
                                    row.kind === 'song'
                                        ? (props.entities[row.key] as Song | undefined)
                                        : undefined
                                }
                                tabbable={false}
                            />
                        </div>
                    </div>
                );
            }
            default:
                return null;
        }
    };

    return createPortal(
        <div
            {...{ [SEARCH_PANEL_ATTR]: '' }}
            className={clsx(styles.panel, arrival.arrive)}
            id={PANEL_LISTBOX_ID}
            onMouseDown={(e) => {
                // Keep focus in the field while the pointer works the panel.
                if (!(e.target as HTMLElement).closest('input')) e.preventDefault();
            }}
            ref={panelRef}
            role="listbox"
            style={
                {
                    '--panel-height': `${maxHeight}px`,
                    '--panel-left': `${left}px`,
                    '--panel-top': `${top}px`,
                    '--panel-width': `${width}px`,
                } as CSSProperties
            }
        >
            <div aria-hidden className={styles.progress} data-on={props.model.outsideLooking} />
            <div className={styles.list} ref={listRef}>
                <div
                    aria-label={hasLibraryHeader ? t('naviConnect.search.inLibrary') : undefined}
                    role={hasLibraryHeader ? 'group' : 'presentation'}
                >
                    {libraryItems.map(renderItem)}
                </div>
                <Fold name="outside" open={outsideItems.length > 0}>
                    <GrowBox>
                        <HoldWhile hold={outsideItems.length === 0}>
                            <div aria-label={t('naviConnect.search.outside')} role="group">
                                {outsideItems.map(renderItem)}
                            </div>
                        </HoldWhile>
                    </GrowBox>
                </Fold>
            </div>
            {props.soundSlot && (
                <div className={styles.pinned} data-key="sound" onPointerMove={onPointer('sound')}>
                    {props.soundSlot}
                </div>
            )}
            {footer && (
                <div
                    aria-selected={props.highlighted === 'footer'}
                    className={styles.footer}
                    data-highlighted={props.highlighted === 'footer'}
                    data-key="footer"
                    id={optionId('footer')}
                    onClick={props.onOpenPage}
                    onPointerMove={onPointer('footer')}
                    role="option"
                >
                    <span aria-hidden className={styles.footerKey}>
                        ↵
                    </span>
                    <span className={styles.footerLabel}>
                        {t('naviConnect.search.seeAllResults')}
                    </span>
                    <Icon icon="arrowRightS" size="sm" />
                </div>
            )}
        </div>,
        document.body,
    );
};
