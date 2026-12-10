import {
    type HotkeyItem as MantineHotkeyItem,
    useHotkeys as useMantineHotkeys,
} from '@mantine/hooks';
import { useMemo } from 'react';

import { useSearchFocused } from '/@/renderer/features/search/hooks/use-search-focused';
import { withPhysicalKeys } from '/@/shared/utils/hotkeys';

const EMPTY_HOTKEYS: MantineHotkeyItem[] = [];

export const useHotkeys = (
    hotkeys: MantineHotkeyItem[],
    tagsToIgnore?: string[],
    triggerOnContentEditable?: boolean,
) => {
    // While the search field or its panel has focus, plain keys are text, not shortcuts.
    const searchFocused = useSearchFocused();
    const physicalHotkeys = useMemo(() => withPhysicalKeys(hotkeys), [hotkeys]);

    useMantineHotkeys(
        searchFocused ? EMPTY_HOTKEYS : physicalHotkeys,
        tagsToIgnore,
        triggerOnContentEditable,
    );
};

export type HotkeyItem = MantineHotkeyItem;
