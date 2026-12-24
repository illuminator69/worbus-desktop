import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { AddToPlaylistAction } from '/@/renderer/features/context-menu/actions/add-to-playlist-action';
import { DownloadAction } from '/@/renderer/features/context-menu/actions/download-action';
import { GetInfoAction } from '/@/renderer/features/context-menu/actions/get-info-action';
import { PlayAction } from '/@/renderer/features/context-menu/actions/play-action';
import { PlayArtistRadioAction } from '/@/renderer/features/context-menu/actions/play-artist-radio-action';
import { SelectAction } from '/@/renderer/features/context-menu/actions/select-action';
import { SetFavoriteAction } from '/@/renderer/features/context-menu/actions/set-favorite-action';
import { SetRatingAction } from '/@/renderer/features/context-menu/actions/set-rating-action';
import { ShareAction } from '/@/renderer/features/context-menu/actions/share-action';
import { ContextMenuPreview } from '/@/renderer/features/context-menu/components/context-menu-preview';
import { openAppPath } from '/@/renderer/utils/open-app-path';
import { ContextMenu } from '/@/shared/components/context-menu/context-menu';
import { AlbumArtist, LibraryItem } from '/@/shared/types/domain-types';

interface AlbumArtistContextMenuProps {
    /** The artist page's All tracks, when its row is too narrow for the button. */
    allTracksLink?: string;
    items: AlbumArtist[];
    type: LibraryItem.ALBUM_ARTIST;
}

export const AlbumArtistContextMenu = ({
    allTracksLink,
    items,
    type,
}: AlbumArtistContextMenuProps) => {
    const { t } = useTranslation();
    const { ids } = useMemo(() => {
        const ids = items.map((item) => item.id);
        return { ids };
    }, [items]);

    return (
        <ContextMenu.Content
            bottomStickyContent={<ContextMenuPreview items={items} itemType={type} />}
        >
            <SelectAction />
            <PlayAction ids={ids} itemType={LibraryItem.ALBUM_ARTIST} />
            <PlayArtistRadioAction artist={items[0]} disabled={items.length > 1} />
            {allTracksLink && (
                <ContextMenu.Item leftIcon="playlist" onSelect={() => openAppPath(allTracksLink)}>
                    {t('page.albumArtistDetail.allTracks')}
                </ContextMenu.Item>
            )}
            <ContextMenu.Divider />
            <AddToPlaylistAction items={ids} itemType={LibraryItem.ALBUM_ARTIST} />
            <ContextMenu.Divider />
            <SetFavoriteAction ids={ids} itemType={LibraryItem.ALBUM_ARTIST} />
            <SetRatingAction ids={ids} itemType={LibraryItem.ALBUM_ARTIST} />
            <ContextMenu.Divider />
            <DownloadAction ids={ids} />
            <ShareAction ids={ids} itemType={LibraryItem.ALBUM_ARTIST} />
            <ContextMenu.Divider />
            <GetInfoAction disabled={items.length === 0} items={items} />
        </ContextMenu.Content>
    );
};
