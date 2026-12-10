import { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import styles from './artist-columns.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { ReleasePill } from '/@/renderer/features/discography/components/release-pill';
import {
    useLbBotSimilarArtists,
    useOpenLbBotArtist,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { artistLinkPath } from '/@/renderer/features/lbbot/utils/external-paths';
import { useArtistPicture } from '/@/renderer/features/photos/hooks/use-artist-pictures';
import { tintHues } from '/@/shared/components/animations/tint-hues';
import { LibraryItem } from '/@/shared/types/domain-types';

const artistFacts = (artist: { artistId: string; imageUrl?: string; name: string }) => ({
    imageId: artist.artistId || null,
    lbImageUrl: artist.imageUrl,
    name: artist.name,
});

/**
 * The round cover of a row: the library's picture for an artist it holds, else a lb-bot or Deezer
 * photo when one is known, else the tint. The circle is the same size whichever it is.
 */
const SimilarCover = ({
    imageId,
    lbImageUrl,
    name,
    owned,
    tint,
}: {
    imageId: null | string;
    lbImageUrl?: string;
    name: string;
    owned: boolean;
    tint: [number, number];
}) => {
    const picture = useArtistPicture({ imageId, lbImageUrl, name, owned });
    if (picture.imageId || picture.imageUrl) {
        return (
            <ItemImage
                containerClassName={styles.artistCover}
                id={picture.imageId}
                itemType={LibraryItem.ALBUM_ARTIST}
                src={picture.imageUrl}
                type="table"
            />
        );
    }
    return (
        <span
            aria-hidden="true"
            className={`${styles.artistCover} ${styles.artistTint}`}
            style={{ '--tint-a': tint[0], '--tint-b': tint[1] } as CSSProperties}
        />
    );
};

/**
 * Similar artists from lb-bot (Call 12), as the side column's rows (board ArtistUnowned): a round
 * cover, the name, Owned or Not owned. Absent when lb-bot has no answer or the hub lacks the route.
 */
export const SimilarArtistList = ({ mbid, name }: { mbid: string; name: string }) => {
    const { t } = useTranslation();
    const { data } = useLbBotSimilarArtists({ images: true, limit: 8, mbid, name });
    // B-407: an artist lb-bot did not match is looked up in the library by name (B-313's rule).
    const artistLink = useOpenLbBotArtist();
    const rows = (data?.artists ?? []).filter((artist) =>
        artistLinkPath(artist.artistId, artist.mbid),
    );
    if (rows.length === 0) return null;
    return (
        <section data-similar-artists="">
            <h2 className={styles.sideLabel}>{t('naviConnect.artistPage.similar')}</h2>
            {rows.map((artist) => {
                const [a, b] = tintHues(artist.mbid || artist.name);
                const row = {
                    artistId: artist.artistId,
                    mbid: artist.mbid,
                    name: artist.name,
                    owned: artist.owned,
                };
                return (
                    <Link
                        aria-busy={artistLink.isPending(row) || undefined}
                        className={styles.artistRow}
                        key={artist.mbid || artist.name}
                        onClick={
                            artistLink.looksUp(row)
                                ? (event) => {
                                      event.preventDefault();
                                      artistLink.open(row);
                                  }
                                : undefined
                        }
                        to={artistLinkPath(artist.artistId, artist.mbid, artist.name)!}
                    >
                        <SimilarCover
                            owned={artist.owned && !!artist.artistId}
                            tint={[a, b]}
                            {...artistFacts(artist)}
                        />
                        <span className={styles.artistName}>{artist.name}</span>
                        <ReleasePill tone={artist.owned ? 'owned' : 'missing'}>
                            {t(
                                artist.owned
                                    ? 'naviConnect.artistPage.owned'
                                    : 'naviConnect.artistPage.notOwned',
                            )}
                        </ReleasePill>
                    </Link>
                );
            })}
        </section>
    );
};
