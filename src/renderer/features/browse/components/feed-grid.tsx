import type { FeedAlbum, FeedTile } from '/@/renderer/features/browse/model/feed';

import { useTranslation } from 'react-i18next';
import { generatePath, useNavigate } from 'react-router';

import { OwnershipBadge, RankChip } from '/@/renderer/features/browse/components/ownership-badge';
import tileStyles from '/@/renderer/features/discover/components/discover-row.module.css';
import { DiscoverTile } from '/@/renderer/features/discover/components/discover-tile';
import { AcquireButton } from '/@/renderer/features/lbbot/components/acquire-button';
import { useResolveBrowseAlbum } from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { useServerAway } from '/@/renderer/features/lbbot/hooks/use-server-away';
import { externalAlbumPathFor } from '/@/renderer/features/lbbot/utils/external-paths';
import { ForkCardGrid } from '/@/renderer/features/shared/components/fork-card-grid';
import { useLibraryContextMenu } from '/@/renderer/features/shared/hooks/use-library-context-menu';
import { AppRoute } from '/@/renderer/router/routes';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';
import { LibraryItem } from '/@/shared/types/domain-types';

/**
 * The grid of a Charts or Editors' picks page: one tile per album, a rank on a chart, the "Not in library"
 * pill on the cover of an album the library lacks, and the same tap as the rows on Browse (the library's album when
 * we hold it, else the outside album page). An unowned album with an id gets the one-tap acquire.
 */
export const FeedGrid = <T extends FeedAlbum>({
    dimmed = false,
    tiles,
}: {
    dimmed?: boolean;
    tiles: FeedTile<T>[];
}) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const openMenu = useLibraryContextMenu();
    const { pending, resolve } = useResolveBrowseAlbum();

    const open = async (album: T) => {
        const target = await resolve(album);
        if (!target) {
            toast.show({
                message: t('naviConnect.browse.couldntMatch', {
                    artist: album.artist,
                    title: album.title,
                }),
            });
            return;
        }
        navigate(
            target.kind === 'library'
                ? generatePath(AppRoute.LIBRARY_ALBUMS_DETAIL, { albumId: target.albumId })
                : externalAlbumPathFor({
                      artist: target.artist,
                      rgid: target.rgid,
                      title: target.title,
                      year: target.year,
                  }),
        );
    };

    return (
        <ForkCardGrid>
            {tiles.map(({ album, badge, key, rank }) => (
                <DiscoverTile
                    action={
                        album.releaseOwned || !album.rgid ? undefined : (
                            <AcquireButton
                                albumPath={externalAlbumPathFor({
                                    artist: album.artist,
                                    rgid: album.rgid,
                                    title: album.title,
                                })}
                                artist={album.artist}
                                className={tileStyles.action}
                                rgid={album.rgid}
                                title={album.title}
                            />
                        )
                    }
                    badge={
                        rank !== null || badge !== 'inLibrary' ? (
                            <>
                                {rank !== null && <RankChip rank={rank} />}
                                {badge !== 'inLibrary' && (
                                    <OwnershipBadge owned={false} rgid={album.rgid} />
                                )}
                            </>
                        ) : undefined
                    }
                    badgePlacement="corners"
                    imageUrl={album.coverUrl}
                    isBusy={pending === `${album.artist}-${album.title}`}
                    isStale={dimmed}
                    isUnowned={!album.releaseOwned}
                    itemType={LibraryItem.ALBUM}
                    key={key}
                    onClick={dimmed ? undefined : () => void open(album)}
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
            ))}
        </ForkCardGrid>
    );
};

/** The server is away and never answered this feed: why, with no Retry to press. */
export const FeedAway = () => {
    const { t } = useTranslation();
    return <Text isMuted>{t('naviConnect.browse.feedAway', { away: useServerAway() })}</Text>;
};

/** A feed that could not be loaded: one line and a Retry, never the empty line. */
export const FeedFailed = ({ onRetry }: { onRetry: () => void }) => {
    const { t } = useTranslation();
    return (
        <Group gap="sm">
            <Text isMuted>{t('naviConnect.browse.feedFailed')}</Text>
            <Button onClick={onRetry} size="compact-sm" variant="subtle">
                {t('naviConnect.search.retry')}
            </Button>
        </Group>
    );
};
