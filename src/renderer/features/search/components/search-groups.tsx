import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import styles from './search-page.module.css';

import tileStyles from '/@/renderer/features/discover/components/discover-row.module.css';
import { DiscoverTile } from '/@/renderer/features/discover/components/discover-tile';
import { AcquireButton } from '/@/renderer/features/lbbot/components/acquire-button';
import { useTileFill } from '/@/renderer/features/lbbot/stores/active-fills.store';
import { itemTypeOf, RowActions } from '/@/renderer/features/search/components/row-actions';
import { RowImage } from '/@/renderer/features/search/components/row-image';
import { type SearchData } from '/@/renderer/features/search/hooks/use-search-data';
import {
    BADGE_KEY,
    type Group,
    groupHidden,
    type GroupType,
    isOutsideOnly,
    type Row,
    rowActions,
    rowHasMenu,
} from '/@/renderer/features/search/model/search-model';
import { ForkCardGrid } from '/@/renderer/features/shared/components/fork-card-grid';
import { useLibraryContextMenu } from '/@/renderer/features/shared/hooks/use-library-context-menu';
import { useSetFavorite } from '/@/renderer/features/shared/hooks/use-set-favorite';
import { useSetRating } from '/@/renderer/features/shared/hooks/use-set-rating';
import { useCurrentServerId } from '/@/renderer/store';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Icon } from '/@/shared/components/icon/icon';
import { Rating } from '/@/shared/components/rating/rating';
import { type Album, type AlbumArtist, LibraryItem, type Song } from '/@/shared/types/domain-types';

const formatDuration = (ms: number): string => {
    const total = Math.round(ms / 1000);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

export interface SearchRowsProps {
    data: Partial<Pick<SearchData, 'retryAlbums' | 'retryArtists' | 'retrying'>> &
        Pick<SearchData, 'entities'>;
    groups: Array<Group & { more?: number }>;
    /** A result was opened or played from here: the page saves the query as a recent search. */
    onOpened?: () => void;
    /** "See all" on a group header: absent, the header shows none. */
    onSeeAll?: (type: GroupType) => void;
    pathFor: (row: Row) => null | string;
    query?: string;
}

interface Props extends SearchRowsProps {
    view: 'cards' | 'rows';
}

/** The second and third lines of a row, read from the library's own object when the row has one. */
const rowLines = (
    row: Row,
    entities: SearchRowsProps['data']['entities'],
    t: (key: string, options?: Record<string, unknown>) => string,
): { meta: string; sub: string } => {
    const entity = entities[row.key] as Album | AlbumArtist | Song | undefined;
    if (!entity) return { meta: '', sub: row.subtitle };
    if (row.kind === 'song') {
        const song = entity as Song;
        return { meta: song.album ?? '', sub: song.artists.map((a) => a.name).join(', ') };
    }
    if (row.kind === 'album') {
        const year = (entity as Album).releaseYear;
        return { meta: year ? String(year) : '', sub: row.subtitle };
    }
    if (row.kind === 'artist') {
        const count = (entity as AlbumArtist).albumCount;
        return {
            meta: '',
            sub: count ? t('entity.albumWithCount', { count }) : row.subtitle,
        };
    }
    return { meta: '', sub: row.subtitle };
};

const BadgePill = ({ row }: { row: Row }) => {
    const { t } = useTranslation();
    // An album being downloaded says that instead, as its tile does elsewhere.
    const fill = useTileFill(row.kind === 'album' ? (row.rgid ?? '') : '');
    if (!row.badge) return null;
    const word = row.badge === 'notInLibrary' ? fill?.word : undefined;
    return <span className={styles.badge}>{word ?? t(BADGE_KEY[row.badge])}</span>;
};

const SongTail = ({ song }: { song: Song }) => {
    const { t } = useTranslation();
    const serverId = useCurrentServerId();
    const setFavorite = useSetFavorite();
    const setRating = useSetRating();
    return (
        <>
            <Rating
                onChange={(value) => setRating(serverId, [song.id], LibraryItem.SONG, value)}
                size="xs"
                value={song.userRating ?? 0}
            />
            <ActionIcon
                aria-label={t(
                    song.userFavorite ? 'action.removeFromFavorites' : 'action.addToFavorites',
                )}
                aria-pressed={song.userFavorite}
                icon="favorite"
                iconProps={{
                    color: song.userFavorite ? 'primary' : 'muted',
                    fill: song.userFavorite ? 'primary' : undefined,
                    size: 'md',
                }}
                onClick={(e) => {
                    e.stopPropagation();
                    setFavorite(serverId, [song.id], LibraryItem.SONG, !song.userFavorite);
                }}
                variant="transparent"
            />
        </>
    );
};

const FailedNote = ({ data, group }: { data: SearchRowsProps['data']; group: Group }) => {
    const { t } = useTranslation();
    // The line stays where it is while a pressed Retry is out and says so: the answer may be the same
    // failure, and a line that only blinked (or did nothing) never showed that it was asked again.
    const retrying =
        (group.type === 'albums' && data.retrying?.albums) ||
        (group.type === 'artists' && data.retrying?.artists);
    if (group.outside.state !== 'failed' && !retrying) return null;
    return (
        <div aria-live="polite" className={styles.note}>
            {t(
                group.type === 'albums'
                    ? 'naviConnect.search.couldntLoadAlbums'
                    : 'naviConnect.search.couldntLoadArtists',
            )}
            {retrying ? (
                <span className={styles.retrying}>{t('naviConnect.search.retrying')}</span>
            ) : (
                <button
                    className={styles.linkButton}
                    onClick={group.type === 'albums' ? data.retryAlbums : data.retryArtists}
                    type="button"
                >
                    {t('naviConnect.search.retry')}
                </button>
            )}
        </div>
    );
};

export const SearchRows = ({
    data,
    groups,
    onOpened,
    onSeeAll,
    pathFor,
    query = '',
}: SearchRowsProps) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const openMenu = useLibraryContextMenu();

    const renderRow = (row: Row, arrive: boolean) => {
        const path = pathFor(row);
        const song = row.kind === 'song' ? (data.entities[row.key] as Song | undefined) : undefined;
        const unownedAlbum = row.kind === 'album' && row.badge === 'notInLibrary' && !!row.rgid;
        const unownedArtist = row.kind === 'artist' && isOutsideOnly(row);
        const lines = rowLines(row, data.entities, t);
        const hasActions = rowActions(row) !== 'none';
        return (
            <div
                className={`${styles.row} ${arrive ? styles.arrive : ''}`}
                data-touch-scope="search-row"
                key={row.key}
                onClick={() => {
                    if (!path) return;
                    onOpened?.();
                    navigate(path);
                }}
                onContextMenu={(e) => {
                    if (!rowHasMenu(row)) return;
                    void openMenu(e, { id: row.id, kind: row.kind });
                }}
            >
                <div className={styles.image} data-round={row.kind === 'artist'}>
                    <RowImage row={row} size={48} />
                </div>
                <div className={styles.text}>
                    <span className={styles.title}>{row.title}</span>
                    <span className={styles.sub}>{lines.sub}</span>
                </div>
                <div className={styles.extra} data-actions={hasActions}>
                    <span className={styles.meta}>{lines.meta}</span>
                    <RowActions
                        className={styles.actions}
                        onActed={onOpened}
                        query={query}
                        row={row}
                        song={song}
                    />
                </div>
                <div className={styles.tail}>
                    {song && <SongTail song={song} />}
                    {row.durationMs ? <span>{formatDuration(row.durationMs)}</span> : null}
                    <BadgePill row={row} />
                    {unownedAlbum && (
                        <AcquireButton
                            albumPath={path}
                            artist={row.subtitle}
                            rgid={row.rgid as string}
                            title={row.title}
                        />
                    )}
                    {unownedArtist && <Icon icon="arrowRightS" size="md" />}
                </div>
            </div>
        );
    };

    return (
        <>
            {groups.map((g) => {
                const outsideItems = g.outside.state === 'done' ? g.outside.items : [];
                if (groupHidden(g)) return null;
                return (
                    <section className={styles.group} key={g.type}>
                        <GroupHeader group={g} onSeeAll={onSeeAll} />
                        {g.owned.map((r) => renderRow(r, false))}
                        {Array.from({ length: g.placeholders }, (_, i) => (
                            <div className={styles.placeholder} key={`ph${i}`}>
                                <div className={styles.phImage} />
                                <div className={styles.phLine} />
                                <span />
                                <span />
                            </div>
                        ))}
                        {outsideItems.map((r) => renderRow(r, true))}
                        <FailedNote data={data} group={g} />
                    </section>
                );
            })}
        </>
    );
};

const GroupHeader = ({
    group,
    onSeeAll,
}: {
    group: Group & { more?: number };
    onSeeAll?: (type: GroupType) => void;
}) => {
    const { t } = useTranslation();
    const outsideShown = group.outside.state === 'done' ? group.outside.items.length : 0;
    const typeKey = {
        albums: 'typeAlbums',
        artists: 'typeArtists',
        playlists: 'typePlaylists',
        songs: 'typeSongs',
    }[group.type];
    return (
        <div className={styles.groupHeader}>
            <span className={styles.groupTitle}>{t(`naviConnect.search.${typeKey}`)}</span>
            <span className={styles.groupCount}>
                {t('naviConnect.search.groupInLibrary', { count: group.owned.length })}
                {group.outside.state === 'looking'
                    ? ` · ${t('naviConnect.search.lookingForMore')}`
                    : outsideShown > 0
                      ? ` · ${t('naviConnect.search.groupMore', { count: outsideShown })}`
                      : ''}
            </span>
            {onSeeAll && !!group.more && (
                <button
                    className={styles.seeAll}
                    onClick={() => onSeeAll(group.type)}
                    type="button"
                >
                    {t('naviConnect.search.seeAllOfType', {
                        count: group.more + group.owned.length + outsideShown,
                    })}
                </button>
            )}
        </div>
    );
};

const SearchCards = ({
    data,
    groups,
    onOpened,
    onSeeAll,
    pathFor,
    query = '',
}: SearchRowsProps) => {
    const navigate = useNavigate();
    const openMenu = useLibraryContextMenu();

    const tile = (row: Row) => {
        const path = pathFor(row);
        const unownedAlbum = row.kind === 'album' && row.badge === 'notInLibrary' && !!row.rgid;
        const song = row.kind === 'song' ? (data.entities[row.key] as Song | undefined) : undefined;
        return (
            <DiscoverTile
                action={
                    unownedAlbum ? (
                        <AcquireButton
                            albumPath={path}
                            artist={row.subtitle}
                            className={tileStyles.action}
                            rgid={row.rgid as string}
                            title={row.title}
                        />
                    ) : rowActions(row) !== 'none' ? (
                        <div className={styles.cardOverlay}>
                            <RowActions onActed={onOpened} query={query} row={row} song={song} />
                        </div>
                    ) : undefined
                }
                badge={row.badge ? <BadgePill row={row} /> : undefined}
                badgePlacement="top-start"
                imageId={row.imageId}
                imageUrl={row.imageUrl}
                isRound={row.kind === 'artist'}
                isUnowned={isOutsideOnly(row)}
                itemType={itemTypeOf(row)}
                key={row.key}
                onClick={
                    path
                        ? () => {
                              onOpened?.();
                              navigate(path);
                          }
                        : undefined
                }
                onContextMenu={(e) => {
                    if (!rowHasMenu(row)) return;
                    void openMenu(e, { id: row.id, kind: row.kind });
                }}
                rgid={row.kind === 'album' ? row.rgid : undefined}
                subtitle={song ? song.artists.map((a) => a.name).join(', ') : row.subtitle}
                title={row.title}
            />
        );
    };

    return (
        <>
            {groups.map((g) => {
                const outsideItems = g.outside.state === 'done' ? g.outside.items : [];
                if (groupHidden(g)) return null;
                return (
                    <section className={styles.group} key={g.type}>
                        <GroupHeader group={g} onSeeAll={onSeeAll} />
                        <ForkCardGrid>
                            {g.owned.map(tile)}
                            {outsideItems.map(tile)}
                            {Array.from({ length: g.placeholders }, (_, i) => (
                                <div className={styles.phCard} key={`ph${i}`}>
                                    <div className={styles.phCover} />
                                    <div className={styles.phLine} />
                                    <div className={styles.phLineShort} />
                                </div>
                            ))}
                        </ForkCardGrid>
                        <FailedNote data={data} group={g} />
                    </section>
                );
            })}
        </>
    );
};

export const SearchGroups = memo((props: Props) =>
    props.view === 'cards' ? <SearchCards {...props} /> : <SearchRows {...props} />,
);
