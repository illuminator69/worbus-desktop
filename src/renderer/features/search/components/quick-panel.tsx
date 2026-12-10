import { type ReactNode, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import styles from './quick-panel.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { type PanelModel } from '/@/renderer/features/search/model/panel-rows';
import { SEARCH_PANEL_ATTR } from '/@/renderer/features/search/model/search-focus';
import { type Row } from '/@/renderer/features/search/model/search-model';
import { Icon } from '/@/shared/components/icon/icon';
import { LibraryItem } from '/@/shared/types/domain-types';

export interface QuickPanelProps {
    anchor: HTMLElement | null;
    highlighted: null | string;
    model: PanelModel;
    onContextMenu: (event: React.MouseEvent<HTMLElement>, row: Row) => void;
    onOpenPage: () => void;
    onOpenRow: (row: Row) => void;
    onRetry: (which: 'albums' | 'artists' | 'both') => void;
    query: string;
    /** True while the next query's rows are loading: a thin line runs at the top. */
    refreshing: boolean;
    /** The pinned "Search by sound" row (Task D5). */
    soundSlot?: ReactNode;
}

const itemTypeOf = (row: Row): LibraryItem =>
    row.kind === 'artist'
        ? LibraryItem.ALBUM_ARTIST
        : row.kind === 'album'
          ? LibraryItem.ALBUM
          : row.kind === 'playlist'
            ? LibraryItem.PLAYLIST
            : LibraryItem.SONG;

const formatDuration = (ms: number): string => {
    const total = Math.round(ms / 1000);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

const PANEL_WIDTH = 560;
const PANEL_MAX_HEIGHT = 680;

export const QuickPanel = (props: QuickPanelProps) => {
    const { t } = useTranslation();
    const listRef = useRef<HTMLDivElement | null>(null);
    const panelRef = useRef<HTMLDivElement | null>(null);

    // The highlighted row stays in view; it never moves because something arrived above it.
    useEffect(() => {
        if (!props.highlighted) return;
        listRef.current
            ?.querySelector(`[data-key="${CSS.escape(props.highlighted)}"]`)
            ?.scrollIntoView({ block: 'nearest' });
    }, [props.highlighted]);

    if (!props.anchor) return null;
    const rect = props.anchor.getBoundingClientRect();
    const width = Math.min(PANEL_WIDTH, window.innerWidth - 16);
    const left = Math.max(
        8,
        Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - 8),
    );
    const top = rect.bottom + 6;
    const maxHeight = Math.min(PANEL_MAX_HEIGHT, window.innerHeight - top - 12);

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

    return createPortal(
        <div
            {...{ [SEARCH_PANEL_ATTR]: '' }}
            className={styles.panel}
            onMouseDown={(e) => {
                // Keep focus in the field while the pointer works the panel.
                if (!(e.target as HTMLElement).closest('input')) e.preventDefault();
            }}
            ref={panelRef}
            style={{ left, maxHeight, top, width }}
        >
            {props.refreshing && <div className={styles.refreshing} />}
            <div className={styles.list} ref={listRef}>
                {body.map((item) => {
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
                                    className={`${styles.row} ${row.badge || row.imageUrl ? styles.arrive : ''}`}
                                    data-highlighted={props.highlighted === item.key}
                                    data-key={item.key}
                                    key={item.key}
                                    onClick={() => props.onOpenRow(row)}
                                    onContextMenu={(e) => props.onContextMenu(e, row)}
                                    role="option"
                                >
                                    <div
                                        className={styles.image}
                                        data-round={row.kind === 'artist'}
                                    >
                                        <ItemImage
                                            height={40}
                                            id={row.imageId}
                                            itemType={itemTypeOf(row)}
                                            src={row.imageUrl}
                                            type="table"
                                            width={40}
                                        />
                                    </div>
                                    <div className={styles.text}>
                                        <span className={styles.title}>{row.title}</span>
                                        <span className={styles.sub}>
                                            {[label(row.kind), row.subtitle]
                                                .filter(Boolean)
                                                .join(' · ')}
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
                })}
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
                    <Icon icon="arrowRightS" size="sm" />
                    <span className={styles.footerLabel}>
                        {t('naviConnect.search.seeAll', { query: props.query.trim() })}
                    </span>
                </div>
            )}
        </div>,
        document.body,
    );
};
