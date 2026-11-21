import { useMemo } from 'react';
import { generatePath, useNavigate } from 'react-router';

import {
    chartTileTarget,
    LB_CHARTS_BECAUSE,
    lbChartAlbums,
    weeklyMissingAlbums,
    weeklyMissingBecause,
} from '../listenbrainz-rows';
import { DiscoverRow } from './discover-row';
import styles from './discover-row.module.css';
import { DiscoverTile } from './discover-tile';

import { AcquireButton } from '/@/renderer/features/lbbot/components/acquire-button';
import {
    useLbBotListenBrainzChart,
    useLbBotPlaylistsMissing,
    useOpenLbBotArtist,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';
import {
    artistLinkPath,
    externalAlbumPathFor,
} from '/@/renderer/features/lbbot/utils/external-paths';
import { freshCoverUrl } from '/@/renderer/features/lbbot/utils/fresh-order';
import { useLibraryContextMenu } from '/@/renderer/features/shared/hooks/use-library-context-menu';
import { AppRoute } from '/@/renderer/router/routes';
import { LibraryItem } from '/@/shared/types/domain-types';
import { iso } from '/@/shared/utils/bidi';

/**
 * Discovery stage 2: the two ListenBrainz Discover rows, drawn as `BrowseRow` draws Deezer's. Both
 * are keyed and opened by release-group id only: an owned tile opens the library's album, an
 * unowned one the album page and carries the Get button (`AcquireButton`, admin-gated itself).
 */

/** `lb-charts`: ListenBrainz's sitewide most played albums this week, then its artists. */
export const LbChartsRow = ({ title }: { title: string }) => {
    const navigate = useNavigate();
    const openMenu = useLibraryContextMenu();
    const { isPending: pendingArtist, open: openArtist } = useOpenLbBotArtist();
    const { data, isLoading } = useLbBotListenBrainzChart('week');

    const cards = useMemo(() => {
        const albums = lbChartAlbums(data).map((album) => {
            const target = chartTileTarget(album);
            const albumPage = externalAlbumPathFor({
                artist: album.artist,
                rgid: album.rgid,
                title: album.title,
            });
            return {
                content: (
                    <DiscoverTile
                        action={
                            album.releaseOwned ? undefined : (
                                <AcquireButton
                                    artist={album.artist}
                                    className={styles.action}
                                    onReview={() => navigate(albumPage)}
                                    rgid={album.rgid}
                                    title={album.title}
                                />
                            )
                        }
                        imageUrl={freshCoverUrl(album)}
                        isUnowned={!album.releaseOwned}
                        itemType={LibraryItem.ALBUM}
                        onClick={() =>
                            navigate(
                                target.kind === 'library'
                                    ? generatePath(AppRoute.LIBRARY_ALBUMS_DETAIL, {
                                          albumId: target.albumId,
                                      })
                                    : albumPage,
                            )
                        }
                        onContextMenu={(event) =>
                            void openMenu(
                                event,
                                album.releaseAlbumId
                                    ? { id: album.releaseAlbumId, kind: 'album' }
                                    : null,
                            )
                        }
                        subtitle={album.artist}
                        title={album.title}
                    />
                ),
                id: `lb-charts-${album.rgid}`,
            };
        });
        // Artists after albums, as on Deezer's chart row.
        const artists = (data?.ready ? data.artists : [])
            .filter((artist) => artistLinkPath(artist.artistId, artist.mbid))
            .map((artist) => ({
                content: (
                    <DiscoverTile
                        imageId={artist.owned ? artist.artistId : null}
                        isBusy={pendingArtist(artist)}
                        isRound
                        isUnowned={!artist.owned}
                        itemType={LibraryItem.ALBUM_ARTIST}
                        onClick={() =>
                            openArtist({
                                artistId: artist.artistId,
                                mbid: artist.mbid,
                                name: artist.name,
                                owned: artist.owned,
                            })
                        }
                        onContextMenu={(event) =>
                            void openMenu(
                                event,
                                artist.owned && artist.artistId
                                    ? { id: artist.artistId, kind: 'artist' }
                                    : null,
                            )
                        }
                        subtitle={artist.owned ? 'In your library' : 'Not in your library'}
                        title={artist.name}
                    />
                ),
                id: `lb-charts-artist-${artist.mbid || artist.name}`,
            }));
        return [...albums, ...artists];
    }, [data, navigate, openArtist, openMenu, pendingArtist]);

    return (
        <DiscoverRow
            because={LB_CHARTS_BECAUSE}
            cards={cards}
            isEmpty={cards.length === 0}
            isLoading={isLoading}
            title={title}
        />
    );
};

/**
 * `weekly-missing`: the albums the ListenBrainz weekly playlists name that the library lacks. The
 * primary user's only: for anyone else the read is never made and the row renders nothing.
 */
export const WeeklyMissingRow = ({ title }: { title: string }) => {
    const navigate = useNavigate();
    const { data, isLoading } = useLbBotPlaylistsMissing();

    const cards = useMemo(
        () =>
            weeklyMissingAlbums(data).map((album) => {
                const albumPage = externalAlbumPathFor({
                    artist: album.artist,
                    rgid: album.rgid,
                    title: album.album,
                });
                return {
                    content: (
                        <DiscoverTile
                            action={
                                <AcquireButton
                                    artist={album.artist}
                                    className={styles.action}
                                    onReview={() => navigate(albumPage)}
                                    rgid={album.rgid}
                                    title={album.album}
                                />
                            }
                            caption={album.playlists.map(iso).join(', ') || undefined}
                            imageUrl={freshCoverUrl(album)}
                            isUnowned
                            itemType={LibraryItem.ALBUM}
                            onClick={() => navigate(albumPage)}
                            subtitle={album.artist}
                            title={album.album}
                        />
                    ),
                    id: `weekly-missing-${album.rgid}`,
                };
            }),
        [data, navigate],
    );

    return (
        <DiscoverRow
            because={weeklyMissingBecause(data?.looseTracks ?? 0)}
            cards={cards}
            isEmpty={cards.length === 0}
            isLoading={isLoading}
            title={title}
        />
    );
};
