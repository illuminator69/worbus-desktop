import clsx from 'clsx';
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import styles from './quick-panel.module.css';

import arrival from '/@/renderer/features/motion/arrival.module.css';
import { Fold } from '/@/renderer/features/motion/fold';
import { GrowBox } from '/@/renderer/features/motion/grow-box';
import { HoldWhile } from '/@/renderer/features/motion/hold-while';
import { RowImage } from '/@/renderer/features/search/components/row-image';
import { type PanelItem, type PanelModel } from '/@/renderer/features/search/model/panel-rows';
import { SEARCH_PANEL_ATTR } from '/@/renderer/features/search/model/search-focus';
import { type Row } from '/@/renderer/features/search/model/search-model';
import { Icon } from '/@/shared/components/icon/icon';

export interface QuickPanelProps {
    anchor: HTMLElement | null;
    highlighted: null | string;
    model: PanelModel;
    onContextMenu: (event: React.MouseEvent<HTMLElement>, row: Row) => void;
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

    // The panel stays under the field when the window is resized (the anchor's rect is read each render).
    const [, setResized] = useState(0);
    useEffect(() => {
        const onResize = () => setResized((n) => n + 1);
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, []);

    // The highlighted row stays in view; it never moves because something arrived above it.
    useEffect(() => {
        if (!props.highlighted) return;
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
    const outsideItems = outsideAt === -1 ? [] : body.slice(outsideAt);

    const renderItem = (item: PanelItem) => {
        switch (item.kind) {
            case 'header':
                return (
                    <div className={styles.header} key={item.key}>
                        {item.label === 'inLibrary'
                            ? t('naviConnect.search.inLibrary')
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
                    <div className={styles.placeholder} key={item.key}>
                        <div className={styles.phImage} />
                        <div className={styles.phLine} />
                        <span />
                    </div>
                );
            case 'retry':
                return (
                    <div className={styles.retry} key={item.key}>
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
                        <button
                            className={styles.retryButton}
                            onClick={() => props.onRetry(item.which)}
                            type="button"
                        >
                            {t('naviConnect.search.retry')}
                        </button>
                    </div>
                );
            case 'row': {
                const row = item.row;
                return (
                    <div
                        className={`${styles.row} ${row.badge || row.imageUrl ? arrival.arrive : ''}`}
                        data-highlighted={props.highlighted === item.key}
                        data-key={item.key}
                        key={item.key}
                        onClick={() => props.onOpenRow(row)}
                        onContextMenu={(e) => props.onContextMenu(e, row)}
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
                        {row.badge ? (
                            <span className={styles.badge}>
                                {t(
                                    row.badge === 'syncing'
                                        ? 'naviConnect.search.badgeSyncing'
                                        : 'naviConnect.search.badgeNotInLibrary',
                                )}
                            </span>
                        ) : (
                            <span className={styles.tail}>
                                {row.durationMs ? formatDuration(row.durationMs) : ''}
                            </span>
                        )}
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
            onMouseDown={(e) => {
                // Keep focus in the field while the pointer works the panel.
                if (!(e.target as HTMLElement).closest('input')) e.preventDefault();
            }}
            ref={panelRef}
            style={
                {
                    '--panel-height': `${maxHeight}px`,
                    '--panel-left': `${left}px`,
                    '--panel-top': `${top}px`,
                    '--panel-width': `${width}px`,
                } as CSSProperties
            }
        >
            <div className={styles.progress} data-on={props.model.outsideLooking} />
            <div className={styles.list} ref={listRef}>
                {libraryItems.map(renderItem)}
                <Fold name="outside" open={outsideItems.length > 0}>
                    <GrowBox>
                        <HoldWhile hold={outsideItems.length === 0}>
                            <div>{outsideItems.map(renderItem)}</div>
                        </HoldWhile>
                    </GrowBox>
                </Fold>
            </div>
            {props.soundSlot && (
                <div className={styles.pinned} data-key="sound">
                    {props.soundSlot}
                </div>
            )}
            {footer && (
                <div
                    className={styles.footer}
                    data-highlighted={props.highlighted === 'footer'}
                    data-key="footer"
                    onClick={props.onOpenPage}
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
