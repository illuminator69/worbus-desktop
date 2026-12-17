import { createContext, useContext } from 'react';
import { useTranslation } from 'react-i18next';

import { setTouchSelecting } from '/@/renderer/components/item-list/helpers/touch-select';
import { ContextMenu, ContextMenuContext } from '/@/shared/components/context-menu/context-menu';

/** True when the menu was opened from a list row, so a selection bar is there for Select to feed. */
export const MenuSelectableContext = createContext(false);

/**
 * Select, in the touch-opened menu only: the list goes into a mode where a tap on a row acts as
 * Ctrl+click until the selection bar's Done, Escape or an empty selection. The mouse menu keeps
 * Ctrl and Shift click and does not show this row.
 */
export const SelectAction = () => {
    const { t } = useTranslation();
    const selectable = useContext(MenuSelectableContext);
    const menu = useContext(ContextMenuContext);

    if (!selectable || menu?.input !== 'touch') return null;

    return (
        <>
            <ContextMenu.Item leftIcon="check" onSelect={() => setTouchSelecting(true)}>
                {t('action.select')}
            </ContextMenu.Item>
            <ContextMenu.Divider />
        </>
    );
};
