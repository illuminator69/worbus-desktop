import clsx from 'clsx';
import { type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { generatePath, useNavigate } from 'react-router';

import styles from './stack-cards.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { OwnershipBadge } from '/@/renderer/features/browse/components/ownership-badge';
import { reasonLine, type StackEntry } from '/@/renderer/features/discover/model/discover-stack';
import { AcquireButton } from '/@/renderer/features/lbbot/components/acquire-button';
import {
    useOpenLbBotArtist,
    useResolveBrowseAlbum,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { externalAlbumPathFor } from '/@/renderer/features/lbbot/utils/external-paths';
import { freshCoverUrl } from '/@/renderer/features/lbbot/utils/fresh-order';
import arrival from '/@/renderer/features/motion/arrival.module.css';
import { ArtistPhoto } from '/@/renderer/features/photos/components/artist-photo';
import { AppRoute } from '/@/renderer/router/routes';
import { Icon } from '/@/shared/components/icon/icon';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';
import { LibraryItem } from '/@/shared/types/domain-types';

/** The rgid a card could be fetched by, '' when its source named none. */
const rgidOf = (e: StackEntry): string => {
    switch (e.target.kind) {
        case 'browse':
            return e.target.album.rgid;
        case 'release':
            return e.target.release.releaseGroupMbid;
        default:
            return '';
    }
};

const artOf = (e: StackEntry): null | string =>
    e.target.kind === 'release' ? freshCoverUrl(e.target.release) : e.art;

/** The skeleton shown until the first answer: ten cards. */
export const StackSkeleton = ({ count = 10 }: { count?: number }) => (
    <div aria-hidden className={styles.grid}>
        {Array.from({ length: count }, (_, i) => (
            <div className={styles.skeleton} key={i} />
        ))}
    </div>
);

/**
 * Cards of the Discover stack, two columns: art, title, "Album . Artist" or "Artist", and the reason
 * in the body colour. Get on albums (the acquire control reviews before it fetches); a chevron on
 * artists, which only open.
 */
export const StackCards = ({
    arrive = false,
    entries,
}: {
    /** The cards replace a skeleton: each rises and fades in, staggered. */
    arrive?: boolean;
    entries: StackEntry[];
}) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { isPending: pendingArtist, open: openArtist } = useOpenLbBotArtist();
    const { pending, resolve } = useResolveBrowseAlbum();

    const open = async (e: StackEntry) => {
        const tgt = e.target;
        if (tgt.kind === 'artist') {
            openArtist({
                artistId: tgt.artist.artistId,
                mbid: tgt.artist.mbid,
                name: tgt.artist.name,
                owned: tgt.artist.owned,
            });
        } else if (tgt.kind === 'browse') {
            const target = await resolve(tgt.album);
            if (!target) {
                toast.show({
                    message: t('naviConnect.browse.couldntMatch', {
                        artist: tgt.album.artist,
                        title: tgt.album.title,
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
        } else {
            navigate(externalAlbumPathFor({ artist: e.subtitle, rgid: rgidOf(e), title: e.title }));
        }
    };

    return (
        <div className={styles.grid}>
            {entries.map((e, index) => {
                const rgid = rgidOf(e);
                const busy =
                    e.target.kind === 'artist'
                        ? pendingArtist({
                              artistId: e.target.artist.artistId,
                              mbid: e.target.artist.mbid,
                              name: e.target.artist.name,
                              owned: e.target.artist.owned,
                          })
                        : e.target.kind === 'browse' &&
                          pending === `${e.target.album.artist}-${e.target.album.title}`;
                return (
                    <div
                        className={clsx(styles.card, busy && styles.busy, arrive && arrival.arrive)}
                        key={e.key}
                        style={
                            arrive
                                ? ({ '--arrive-delay': `${index * 30}ms` } as CSSProperties)
                                : undefined
                        }
                    >
                        <button
                            aria-label={`${e.title}. ${reasonLine(e.reason)}`}
                            className={styles.open}
                            onClick={() => void open(e)}
                            type="button"
                        >
                            {e.target.kind === 'artist' ? (
                                <ArtistPhoto
                                    className={styles.art}
                                    containerClassName={`${styles.art} ${styles.round}`}
                                    imageId={null}
                                    lbImageUrl={e.target.artist.imageUrl}
                                    name={e.target.artist.name}
                                    owned={false}
                                    type="itemCard"
                                />
                            ) : (
                                <ItemImage
                                    className={styles.art}
                                    containerClassName={styles.art}
                                    id={null}
                                    itemType={LibraryItem.ALBUM}
                                    src={artOf(e)}
                                    type="itemCard"
                                />
                            )}
                            <span className={styles.text}>
                                <span className={styles.titleRow}>
                                    <Text className={styles.line} fw={600}>
                                        {e.title}
                                    </Text>
                                    {e.target.kind !== 'artist' && e.action === 'get' && (
                                        <span className={styles.pill}>
                                            <OwnershipBadge owned={false} />
                                        </span>
                                    )}
                                </span>
                                <Text className={styles.line} isMuted size="sm">
                                    {e.isArtist
                                        ? t('naviConnect.browse.stackArtist')
                                        : t('naviConnect.browse.stackAlbum', {
                                              artist: e.subtitle,
                                          })}
                                </Text>
                                <Text className={styles.line} size="sm">
                                    {reasonLine(e.reason)}
                                </Text>
                            </span>
                        </button>
                        <span className={styles.side}>
                            {e.action === 'get' ? (
                                rgid ? (
                                    <AcquireButton
                                        artist={e.subtitle}
                                        onReview={() =>
                                            navigate(
                                                externalAlbumPathFor({
                                                    artist: e.subtitle,
                                                    rgid,
                                                    title: e.title,
                                                }),
                                            )
                                        }
                                        rgid={rgid}
                                        title={e.title}
                                    />
                                ) : null
                            ) : (
                                <Icon icon="arrowRightS" />
                            )}
                        </span>
                    </div>
                );
            })}
        </div>
    );
};
