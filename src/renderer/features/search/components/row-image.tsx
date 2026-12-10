import type { Row } from '/@/renderer/features/search/model/search-model';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { ArtistPhoto } from '/@/renderer/features/photos/components/artist-photo';
import { LibraryItem } from '/@/shared/types/domain-types';

const itemTypeOf = (row: Row): LibraryItem =>
    row.kind === 'artist'
        ? LibraryItem.ALBUM_ARTIST
        : row.kind === 'album'
          ? LibraryItem.ALBUM
          : row.kind === 'playlist'
            ? LibraryItem.PLAYLIST
            : LibraryItem.SONG;

/**
 * The picture of a search row, in the square its row gives it. An artist row goes through the photo
 * hook: the library's artist keeps its own picture, an outside artist takes lb-bot's, else Deezer's.
 */
export const RowImage = ({ row, size }: { row: Row; size: number }) =>
    row.kind === 'artist' ? (
        <ArtistPhoto
            height={size}
            imageId={row.imageId}
            lbImageUrl={row.badge ? row.imageUrl : null}
            name={row.title}
            owned={!row.badge}
            type="table"
            width={size}
        />
    ) : (
        <ItemImage
            height={size}
            id={row.imageId}
            itemType={itemTypeOf(row)}
            src={row.imageUrl}
            type="table"
            width={size}
        />
    );
