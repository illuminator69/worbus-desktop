import type { Row } from '/@/renderer/features/search/model/search-model';

import { generatePath } from 'react-router';

import {
    externalAlbumPathFor,
    externalArtistPath,
} from '/@/renderer/features/lbbot/utils/external-paths';
import { AppRoute } from '/@/renderer/router/routes';

/**
 * Where a search row opens. A library row opens its own page, a song opens its album (as the palette
 * did), and an outside row opens lb-bot's virtual page, except an album the library holds, which opens
 * the library album (`libraryAlbumIdByRgid` finds it from the library half).
 */
export const searchRowPath = (
    row: Row,
    ctx: {
        albumIdOfSong: (songId: string) => string | undefined;
        libraryAlbumIdByRgid: (rgid: string) => string | undefined;
    },
): null | string => {
    switch (row.kind) {
        case 'album': {
            if (row.ownedInLibrary || row.badge === undefined || row.badge === 'inLibrary') {
                const id =
                    (row.rgid ? ctx.libraryAlbumIdByRgid(row.rgid) : undefined) ||
                    (row.rgid && row.id === '' ? undefined : row.id);
                if (id) return generatePath(AppRoute.LIBRARY_ALBUMS_DETAIL, { albumId: id });
            }
            if (row.rgid === undefined) {
                return generatePath(AppRoute.LIBRARY_ALBUMS_DETAIL, { albumId: row.id });
            }
            return externalAlbumPathFor({ artist: row.subtitle, rgid: row.rgid, title: row.title });
        }
        case 'artist':
            if (row.mbid && row.badge === 'notInLibrary')
                return externalArtistPath(row.mbid, row.title);
            return generatePath(AppRoute.LIBRARY_ALBUM_ARTISTS_DETAIL, { albumArtistId: row.id });
        case 'playlist':
            return generatePath(AppRoute.PLAYLISTS_DETAIL_SONGS, { playlistId: row.id });
        case 'song': {
            const albumId = ctx.albumIdOfSong(row.id);
            return albumId ? generatePath(AppRoute.LIBRARY_ALBUMS_DETAIL, { albumId }) : null;
        }
        default:
            return null;
    }
};
