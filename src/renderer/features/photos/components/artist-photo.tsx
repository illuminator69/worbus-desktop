import type { PictureHint } from '/@/renderer/features/photos/model/artist-picture';
import type { ComponentProps } from 'react';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { useArtistPicture } from '/@/renderer/features/photos/hooks/use-artist-pictures';
import { LibraryItem } from '/@/shared/types/domain-types';

export interface ArtistFacts {
    name: string;
    owned: boolean;
    pictureHint?: PictureHint;
}

type ItemImageProps = ComponentProps<typeof ItemImage>;

/**
 * `ItemImage`, handed the Navidrome id or a lb-bot/Deezer URL by `useArtistPicture` when `artist` is
 * given, and exactly what it was given otherwise (so one component serves a card that shows albums
 * and artists alike). It adds no element and no size: a photo arriving changes the pixels inside the
 * box its surface already sized and nothing around it. `id` and `src` are the artist's own (the
 * server's id, lb-bot's URL).
 */
export const ArtistAwareImage = ({
    artist,
    id,
    src,
    ...rest
}: ItemImageProps & { artist?: ArtistFacts }) => {
    const picture = useArtistPicture({
        imageId: id ?? null,
        lbImageUrl: src,
        name: artist?.name ?? '',
        owned: artist?.owned ?? true,
        pictureHint: artist?.pictureHint,
    });
    return (
        <ItemImage
            {...rest}
            id={artist ? picture.imageId : id}
            src={artist ? picture.imageUrl : src}
        />
    );
};

/** An artist's picture: `ArtistAwareImage` for a surface that only ever draws artists. */
export const ArtistPhoto = ({
    imageId,
    lbImageUrl,
    name,
    owned,
    pictureHint,
    ...rest
}: ArtistFacts &
    Omit<ItemImageProps, 'id' | 'itemType' | 'src'> & {
        imageId: null | string | undefined;
        lbImageUrl?: null | string;
    }) => (
    <ArtistAwareImage
        {...rest}
        artist={{ name, owned, pictureHint }}
        id={imageId}
        itemType={LibraryItem.ALBUM_ARTIST}
        src={lbImageUrl}
    />
);
