import { useContext } from 'react';
import { useTranslation } from 'react-i18next';

import { ContextMenu, ContextMenuContext } from '/@/shared/components/context-menu/context-menu';

/**
 * What the sidebar playlist list does on a drop, handed to its context menu so a finger can do it
 * without a drag: file the playlist into a folder (the folder-header drop) and move it one place
 * up or down (the row-edge drop).
 */
export interface SidebarPlaylistMenu {
    /** The folder the playlist is in now ('' for none): its entry is disabled. */
    currentFolder: string;
    /** Every folder path the sidebar knows. */
    folders: string[];
    /** Absent when the list has no manual order (sidebar sorting off) or the row has no neighbour there. */
    onMoveDown?: () => void;
    onMoveToFolder: (folderPath: string) => void;
    onMoveUp?: () => void;
}

interface SidebarPlaylistMoveActionProps {
    sidebar?: SidebarPlaylistMenu;
}

/** Touch menu only: the mouse keeps dragging. */
export const SidebarPlaylistMoveAction = ({ sidebar }: SidebarPlaylistMoveActionProps) => {
    const { t } = useTranslation();
    const menu = useContext(ContextMenuContext);

    if (!sidebar || menu?.input !== 'touch') return null;

    const hasFolders = sidebar.folders.length > 0 || sidebar.currentFolder !== '';
    const hasOrder = Boolean(sidebar.onMoveUp || sidebar.onMoveDown);
    if (!hasFolders && !hasOrder) return null;

    return (
        <>
            {hasFolders && (
                <ContextMenu.Submenu isCloseDisabled>
                    <ContextMenu.SubmenuTarget>
                        <ContextMenu.Item
                            leftIcon="folder"
                            onSelect={() => undefined}
                            rightIcon="arrowRightS"
                        >
                            {t('action.moveToFolder')}
                        </ContextMenu.Item>
                    </ContextMenu.SubmenuTarget>
                    <ContextMenu.SubmenuContent>
                        {sidebar.currentFolder !== '' && (
                            <ContextMenu.Item
                                leftIcon="folder"
                                onSelect={() => sidebar.onMoveToFolder('')}
                            >
                                {t('action.moveToRoot')}
                            </ContextMenu.Item>
                        )}
                        {sidebar.folders.map((folder) => (
                            <ContextMenu.Item
                                disabled={folder === sidebar.currentFolder}
                                key={folder}
                                leftIcon="folder"
                                onSelect={() => sidebar.onMoveToFolder(folder)}
                            >
                                {folder}
                            </ContextMenu.Item>
                        ))}
                    </ContextMenu.SubmenuContent>
                </ContextMenu.Submenu>
            )}
            {sidebar.onMoveUp && (
                <ContextMenu.Item leftIcon="arrowUpS" onSelect={sidebar.onMoveUp}>
                    {t('action.moveUp')}
                </ContextMenu.Item>
            )}
            {sidebar.onMoveDown && (
                <ContextMenu.Item leftIcon="arrowDownS" onSelect={sidebar.onMoveDown}>
                    {t('action.moveDown')}
                </ContextMenu.Item>
            )}
            <ContextMenu.Divider />
        </>
    );
};
