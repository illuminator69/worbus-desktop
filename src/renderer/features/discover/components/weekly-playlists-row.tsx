import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { generatePath, useNavigate } from 'react-router';

import { DiscoverRow } from './discover-row';
import styles from './discover-row.module.css';
import { DiscoverTile } from './discover-tile';

import {
    weeklyMissingAlbums,
    weeklyRowItems,
} from '/@/renderer/features/discover/listenbrainz-rows';
import { AcquireButton } from '/@/renderer/features/lbbot/components/acquire-button';
import { useLbBotPlaylistsMissing } from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { externalAlbumPathFor } from '/@/renderer/features/lbbot/utils/external-paths';
import { playlistsQueries } from '/@/renderer/features/playlists/api/playlists-api';
import { useLibraryContextMenu } from '/@/renderer/features/shared/hooks/use-library-context-menu';
import { AppRoute } from '/@/renderer/router/routes';
import { useCurrentServerId } from '/@/renderer/store';
import { LibraryItem, PlaylistListSort, SortOrder } from '/@/shared/types/domain-types';

/**
 * "Your weekly playlists and the albums from them", the top row of the Discover page.
 *
 * First the ListenBrainz playlists (Daily Jams, Weekly Jams, Weekly Exploration), which arrive as
 * ordinary Navidrome playlists written by the `listenbrainz-daily-playlist` plugin: a name filter,
 * no lb-bot route, sharing the sidebar's playlist query. Then the albums those playlists name that
 * the library lacks (lb-bot's `playlists/missing`, the primary user's only), each "Not in library"
 * with Get. The order and the de-duplication are `weeklyRowItems`. A row with neither renders nothing.
 *
 * The prefix is an observation, not a contract: confirmed against the live server on 2026-09-23
 * ("ListenBrainz Daily Jams", "ListenBrainz Weekly Jams", "ListenBrainz Weekly Exploration"); if the
 * plugin renames them the playlist half goes quiet rather than wrong. A library whose tags carry no
 * MBIDs gets no playlists and, for this half, an honest empty.
 */

/** Also written down in `navi-connect/CLAUDE.md` §6, with the row ids. */
export const LISTENBRAINZ_PREFIX = 'ListenBrainz ';

export const WeeklyPlaylistsRow = ({ title }: { title: string }) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const openMenu = useLibraryContextMenu();
    const serverId = useCurrentServerId();

    const playlistsQuery = useQuery(
        playlistsQueries.list({
            options: { staleTime: 1000 * 60 * 5 },
            query: {
                sortBy: PlaylistListSort.NAME,
                sortOrder: SortOrder.ASC,
                startIndex: 0,
            },
            serverId,
        }),
    );
    const missingQuery = useLbBotPlaylistsMissing();

    const items = useMemo(
        () =>
            weeklyRowItems(
                (playlistsQuery.data?.items ?? []).filter((p) =>
                    p.name.startsWith(LISTENBRAINZ_PREFIX),
                ),
                weeklyMissingAlbums(missingQuery.data),
            ),
        [playlistsQuery.data, missingQuery.data],
    );

    const cards = useMemo(
        () =>
            items.map((item) => {
                if (item.kind === 'playlist') {
                    const { playlist } = item;
                    return {
                        content: (
                            <DiscoverTile
                                imageId={playlist.imageId ?? playlist.id}
                                imageUrl={playlist.imageUrl}
                                itemType={LibraryItem.PLAYLIST}
                                onClick={() =>
                                    navigate(
                                        generatePath(AppRoute.PLAYLISTS_DETAIL_SONGS, {
                                            playlistId: playlist.id,
                                        }),
                                    )
                                }
                                onContextMenu={(event) =>
                                    void openMenu(event, { id: playlist.id, kind: 'playlist' })
                                }
                                subtitle={playlist.description ?? undefined}
                                // "Daily Jams" rather than "ListenBrainz Daily Jams": the row says
                                // where they come from.
                                title={playlist.name.slice(LISTENBRAINZ_PREFIX.length)}
                            />
                        ),
                        id: item.key,
                    };
                }
                const { album } = item;
                const open = () =>
                    navigate(
                        externalAlbumPathFor({
                            artist: album.artist,
                            rgid: album.rgid,
                            title: album.album,
                        }),
                    );
                return {
                    content: (
                        <DiscoverTile
                            action={
                                album.rgid ? (
                                    <AcquireButton
                                        artist={album.artist}
                                        className={styles.action}
                                        onReview={open}
                                        rgid={album.rgid}
                                        title={album.album}
                                    />
                                ) : undefined
                            }
                            badge={
                                <span
                                    className={clsx(styles.ownedBadge, styles.notOwned)}
                                    data-owned-badge="not-owned"
                                >
                                    {t('common.notOwned')}
                                </span>
                            }
                            badgePlacement="top-start"
                            imageUrl={album.coverUrl}
                            isUnowned
                            itemType={LibraryItem.ALBUM}
                            onClick={album.rgid ? open : undefined}
                            subtitle={album.artist}
                            title={album.album}
                        />
                    ),
                    id: item.key,
                };
            }),
        [items, navigate, openMenu, t],
    );

    return (
        <DiscoverRow
            because={t('naviConnect.browse.weeklyPlaylistsLine')}
            cards={cards}
            isEmpty={cards.length === 0}
            isLoading={playlistsQuery.isLoading || missingQuery.isLoading}
            title={title}
        />
    );
};
