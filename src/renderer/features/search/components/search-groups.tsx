import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import styles from './search-page.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { DiscoverTile } from '/@/renderer/features/discover/components/discover-tile';
import { AcquireButton } from '/@/renderer/features/lbbot/components/acquire-button';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { type SearchData } from '/@/renderer/features/search/hooks/use-search-data';
import { type Group, type Row } from '/@/renderer/features/search/model/search-model';
import { ForkCardGrid } from '/@/renderer/features/shared/components/fork-card-grid';
import { useLibraryContextMenu } from '/@/renderer/features/shared/hooks/use-library-context-menu';
import { useSetFavorite } from '/@/renderer/features/shared/hooks/use-set-favorite';
import { useSetRating } from '/@/renderer/features/shared/hooks/use-set-rating';
import { useCurrentServerId } from '/@/renderer/store';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Icon } from '/@/shared/components/icon/icon';
import { Rating } from '/@/shared/components/rating/rating';
import { LibraryItem, type Song } from '/@/shared/types/domain-types';
import { Play } from '/@/shared/types/types';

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

interface Props {
    data: SearchData;
    groups: Group[];
    pathFor: (row: Row) => null | string;
    view: 'cards' | 'rows';
}

const BadgePill = ({ row }: { row: Row }) => {
    const { t } = useTranslation();
    if (!row.badge) return null;
    return (
        <span className={styles.badge}>
            {t(
                row.badge === 'syncing'
                    ? 'naviConnect.search.badgeSyncing'
                    : 'naviConnect.search.badgeNotInLibrary',
            )}
        </span>
    );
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

const SearchRows = ({ data, groups, pathFor }: Omit<Props, 'view'>) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const openMenu = useLibraryContextMenu();
    const player = usePlayer();

    const renderRow = (row: Row, arrive: boolean) => {
        const path = pathFor(row);
        const song = row.kind === 'song' ? (data.entities[row.key] as Song | undefined) : undefined;
        const unownedAlbum = row.kind === 'album' && row.badge === 'notInLibrary' && !!row.rgid;
        const unownedArtist = row.kind === 'artist' && !!row.badge;
        return (
            <div
                className={`${styles.row} ${arrive ? styles.arrive : ''}`}
                key={row.key}
                onClick={() => path && navigate(path)}
                onContextMenu={(e) => {
                    if (row.badge || row.ownedInLibrary) return;
                    void openMenu(e, { id: row.id, kind: row.kind });
                }}
                onDoubleClick={() => {
                    if (song) player.addToQueueByData([song], Play.NOW, song.id);
                }}
            >
                <div className={styles.image} data-round={row.kind === 'artist'}>
                    <ItemImage
                        height={56}
                        id={row.imageId}
                        itemType={itemTypeOf(row)}
                        src={row.imageUrl}
                        type="table"
                        width={56}
                    />
                </div>
                <div className={styles.text}>
                    <span className={styles.title}>{row.title}</span>
                    <span className={styles.sub}>{row.subtitle}</span>
                </div>
                <div className={styles.tail}>
                    {song && <SongTail song={song} />}
                    {row.durationMs ? <span>{formatDuration(row.durationMs)}</span> : null}
                    <BadgePill row={row} />
                    {unownedAlbum && (
                        <AcquireButton
                            artist={row.subtitle}
                            onReview={() => path && navigate(path)}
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
                if (
                    g.owned.length === 0 &&
                    outsideItems.length === 0 &&
                    g.placeholders === 0 &&
                    g.outside.state !== 'failed'
                ) {
                    return null;
                }
                return (
                    <section className={styles.group} key={g.type}>
                        <GroupHeader group={g} />
                        {g.owned.map((r) => renderRow(r, false))}
                        {Array.from({ length: g.placeholders }, (_, i) => (
                            <div className={styles.placeholder} key={`ph${i}`}>
                                <div className={styles.phImage} />
                                <div className={styles.phLine} />
                                <span />
                            </div>
                        ))}
                        {outsideItems.map((r) => renderRow(r, true))}
                        {g.outside.state === 'failed' && (
                            <div className={styles.note}>
                                {t(
                                    g.type === 'albums'
                                        ? 'naviConnect.search.couldntLoadAlbums'
                                        : 'naviConnect.search.couldntLoadArtists',
                                )}
                                <button
                                    className={styles.linkButton}
                                    onClick={
                                        g.type === 'albums' ? data.retryAlbums : data.retryArtists
                                    }
                                    type="button"
                                >
                                    {t('naviConnect.search.retry')}
                                </button>
                            </div>
                        )}
                    </section>
                );
            })}
        </>
    );
};

const GroupHeader = ({ group }: { group: Group }) => {
    const { t } = useTranslation();
    const more = group.outside.state === 'done' ? group.outside.items.length : 0;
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
                    : more > 0
                      ? ` · ${t('naviConnect.search.groupMore', { count: more })}`
                      : ''}
            </span>
        </div>
    );
};

const SearchCards = ({ data, groups, pathFor }: Omit<Props, 'view'>) => {
    const navigate = useNavigate();
    const openMenu = useLibraryContextMenu();
    const { t } = useTranslation();

    const tile = (row: Row) => {
        const path = pathFor(row);
        const unownedAlbum = row.kind === 'album' && row.badge === 'notInLibrary' && !!row.rgid;
        return (
            <DiscoverTile
                action={
                    unownedAlbum ? (
                        <AcquireButton
                            artist={row.subtitle}
                            onReview={() => path && navigate(path)}
                            rgid={row.rgid as string}
                            title={row.title}
                        />
                    ) : undefined
                }
                badge={row.badge ? <BadgePill row={row} /> : undefined}
                badgePlacement="top-start"
                imageId={row.imageId}
                imageUrl={row.imageUrl}
                isRound={row.kind === 'artist'}
                isUnowned={!!row.badge}
                itemType={itemTypeOf(row)}
                key={row.key}
                onClick={path ? () => navigate(path) : undefined}
                onContextMenu={(e) => {
                    if (row.badge || row.ownedInLibrary) return;
                    void openMenu(e, { id: row.id, kind: row.kind });
                }}
                subtitle={row.subtitle}
                title={row.title}
            />
        );
    };

    return (
        <>
            {groups.map((g) => {
                const outsideItems = g.outside.state === 'done' ? g.outside.items : [];
                if (g.owned.length + outsideItems.length === 0 && g.placeholders === 0) return null;
                return (
                    <section className={styles.group} key={g.type}>
                        <GroupHeader group={g} />
                        <ForkCardGrid>
                            {g.owned.map(tile)}
                            {outsideItems.map(tile)}
                            {Array.from({ length: g.placeholders }, (_, i) => (
                                <div className={styles.phImage} key={`ph${i}`} />
                            ))}
                        </ForkCardGrid>
                        {g.outside.state === 'failed' && (
                            <div className={styles.note}>
                                {t('naviConnect.search.couldntReach')}
                                <button
                                    className={styles.linkButton}
                                    onClick={
                                        g.type === 'albums' ? data.retryAlbums : data.retryArtists
                                    }
                                    type="button"
                                >
                                    {t('naviConnect.search.retry')}
                                </button>
                            </div>
                        )}
                    </section>
                );
            })}
        </>
    );
};

export const SearchGroups = memo((props: Props) =>
    props.view === 'cards' ? <SearchCards {...props} /> : <SearchRows {...props} />,
);
