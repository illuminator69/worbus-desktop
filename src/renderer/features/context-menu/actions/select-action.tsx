import { createContext, useContext } from 'react';
import { useTranslation } from 'react-i18next';

import { startTouchSelecting } from '/@/renderer/components/item-list/helpers/touch-select';
import { ContextMenu, ContextMenuContext } from '/@/shared/components/context-menu/context-menu';

/** The list the menu was opened from, when it has a selection bar for Select to feed. */
export const MenuSelectableContext = createContext<null | object>(null);

/**
 * Select, in the touch-opened menu only: the list goes into a mode where a tap on a row acts as
 * Ctrl+click until the selection bar's Done, Escape or an empty selection. The mouse menu keeps
 * Ctrl and Shift click and does not show this row.
 */
export const SelectAction = () => {
    const { t } = useTranslation();
    const selectList = useContext(MenuSelectableContext);
    const menu = useContext(ContextMenuContext);

    if (!selectList || menu?.input !== 'touch') return null;

    return (
        <>
            <ContextMenu.Item leftIcon="check" onSelect={() => startTouchSelecting(selectList)}>
                {t('action.select')}
            </ContextMenu.Item>
            <ContextMenu.Divider />
        </>
    );
};
