import { openContextModal } from '@mantine/modals';
import { type KeyboardEvent, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './row-actions.module.css';

import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { markNextQueueSource } from '/@/renderer/features/player/utils/saved-queue-source';
import { rowActions } from '/@/renderer/features/search/model/search-model';
import { type Row } from '/@/renderer/features/search/model/search-model';
import {
    LONG_PRESS_PLAY_BEHAVIOR,
    PlayTooltip,
} from '/@/renderer/features/shared/components/play-button-group';
import { usePlayButtonClick } from '/@/renderer/features/shared/hooks/use-play-button-click';
import { useCurrentServerId } from '/@/renderer/store';
import { ActionIcon, ActionIconGroup } from '/@/shared/components/action-icon/action-icon';
import { Tooltip } from '/@/shared/components/tooltip/tooltip';
import { LibraryItem, type Song } from '/@/shared/types/domain-types';
import { Play } from '/@/shared/types/types';

export const itemTypeOf = (row: Row): LibraryItem =>
    row.kind === 'artist'
        ? LibraryItem.ALBUM_ARTIST
        : row.kind === 'album'
          ? LibraryItem.ALBUM
          : row.kind === 'playlist'
            ? LibraryItem.PLAYLIST
            : LibraryItem.SONG;

// Enter and Space press the button (not the row behind it); Tab keeps its normal job.
const keyHandler = (onPlay: () => void) => (e: KeyboardEvent) => {
    if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        onPlay();
    } else if (e.key === 'Tab') {
        e.stopPropagation();
    }
};

interface RowActionsProps {
    className?: string;
    /** Called after any of the four buttons acted (the panel closes, a recent is saved). */
    onActed?: () => void;
    query: string;
    row: Row;
    song?: Song;
    /** The quick panel keeps the buttons out of the tab order: Tab closes it. */
    tabbable?: boolean;
}

/**
 * The four buttons of the original search window on a library row: Play, Play next, Add to queue, Save
 * to playlist (a playlist row has no Save to playlist; a row that is not in the library has no group).
 * Where they appear (row hover, the highlighted panel row, a card) is the parent's rule.
 */
export const RowActions = ({
    className,
    onActed,
    query,
    row,
    song,
    tabbable = true,
}: RowActionsProps) => {
    const { t } = useTranslation();
    const { addToQueueByData, addToQueueByFetch } = usePlayer();
    const serverId = useCurrentServerId();
    const shown = rowActions(row);
    const itemType = itemTypeOf(row);

    const handlePlay = (type: Play) => {
        if (!serverId) return;
        // I-040: a search result is a plain queue named after the search.
        if (type === Play.NOW) markNextQueueSource('manual', `Search: ${query}`);
        if (itemType === LibraryItem.SONG && song) addToQueueByData([song], type);
        else addToQueueByFetch(serverId, [row.id], itemType, type);
        onActed?.();
    };

    const next = usePlayButtonClick({
        onClick: () => handlePlay(Play.NEXT),
        onLongPress: () => handlePlay(LONG_PRESS_PLAY_BEHAVIOR[Play.NEXT]),
    });
    const now = usePlayButtonClick({
        onClick: () => handlePlay(Play.NOW),
        onLongPress: () => handlePlay(LONG_PRESS_PLAY_BEHAVIOR[Play.NOW]),
    });
    const last = usePlayButtonClick({
        onClick: () => handlePlay(Play.LAST),
        onLongPress: () => handlePlay(LONG_PRESS_PLAY_BEHAVIOR[Play.LAST]),
    });

    if (shown === 'none') return null;

    const openPlaylistModal = () => {
        const modalProps: { albumId?: string[]; artistId?: string[]; songId?: string[] } = {};
        if (itemType === LibraryItem.ALBUM) modalProps.albumId = [row.id];
        else if (itemType === LibraryItem.ALBUM_ARTIST) modalProps.artistId = [row.id];
        else modalProps.songId = [row.id];
        openContextModal({
            innerProps: modalProps,
            modal: 'addToPlaylist',
            size: 'lg',
            title: t('page.contextMenu.addToPlaylist'),
        });
        onActed?.();
    };

    const tab = tabbable ? undefined : -1;
    const stop = (e: MouseEvent) => e.stopPropagation();

    return (
        <ActionIconGroup
            className={`${styles.group} ${className ?? ''}`}
            onClick={stop}
            onDoubleClick={stop}
        >
            <PlayTooltip type={Play.NOW}>
                <ActionIcon
                    aria-label={t('player.play')}
                    icon="mediaPlay"
                    size="xs"
                    variant="default"
                    {...now.handlers}
                    {...now.props}
                    onKeyDown={keyHandler(() => handlePlay(Play.NOW))}
                    tabIndex={tab}
                />
            </PlayTooltip>
            <PlayTooltip type={Play.NEXT}>
                <ActionIcon
                    aria-label={t('player.addNext')}
                    icon="mediaPlayNext"
                    size="xs"
                    variant="default"
                    {...next.handlers}
                    {...next.props}
                    onKeyDown={keyHandler(() => handlePlay(Play.NEXT))}
                    tabIndex={tab}
                />
            </PlayTooltip>
            <PlayTooltip type={Play.LAST}>
                <ActionIcon
                    aria-label={t('player.addLast')}
                    icon="mediaPlayLast"
                    size="xs"
                    variant="default"
                    {...last.handlers}
                    {...last.props}
                    onKeyDown={keyHandler(() => handlePlay(Play.LAST))}
                    tabIndex={tab}
                />
            </PlayTooltip>
            {shown === 'playAndSave' && (
                <Tooltip label={t('action.addToPlaylist')}>
                    <ActionIcon
                        aria-label={t('action.addToPlaylist')}
                        icon="playlistAdd"
                        onClick={(event) => {
                            event.stopPropagation();
                            event.preventDefault();
                            openPlaylistModal();
                        }}
                        onKeyDown={keyHandler(openPlaylistModal)}
                        size="xs"
                        tabIndex={tab}
                        variant="default"
                    />
                </Tooltip>
            )}
        </ActionIconGroup>
    );
};
