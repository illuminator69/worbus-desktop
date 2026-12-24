import { AnimatePresence, motion } from 'motion/react';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './selection-dialog.module.css';

import i18n from '/@/i18n/i18n';
import {
    ItemListStateActions,
    useItemListStateSubscription,
} from '/@/renderer/components/item-list/helpers/item-list-state';
import {
    endTouchSelecting,
    registerSelectBar,
    useTouchSelecting,
} from '/@/renderer/components/item-list/helpers/touch-select';
import { ContextMenuController } from '/@/renderer/features/context-menu/context-menu-controller';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { animationProps } from '/@/shared/components/animations/animation-props';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Icon } from '/@/shared/components/icon/icon';
import { Kbd } from '/@/shared/components/kbd/kbd';
import { Popover } from '/@/shared/components/popover/popover';
import { Table } from '/@/shared/components/table/table';
import { Text } from '/@/shared/components/text/text';
import { inMessage } from '/@/shared/components/toast/message-focus';

const controls = [
    {
        control1: <Kbd>CTRL</Kbd>,
        control2: <Kbd>A</Kbd>,
        label: i18n.t('action.selectAll'),
    },
    {
        control1: <Kbd>CTRL</Kbd>,
        control2: <Icon fill="default" icon="mouseLeftClick" />,
        label: i18n.t('action.addOrRemoveFromSelection'),
    },
    {
        control1: <Kbd>SHIFT</Kbd>,
        control2: <Icon fill="default" icon="mouseLeftClick" />,
        label: i18n.t('action.selectRangeOfItems'),
    },
];

export const SelectionDialog = ({ internalState }: { internalState: ItemListStateActions }) => {
    const { t } = useTranslation();

    const isListExpanded = useItemListStateSubscription(internalState, (state) =>
        state ? state.expanded.size > 0 : false,
    );

    const selectedCount = useItemListStateSubscription(internalState, (state) =>
        state ? state.selected.size : 0,
    );

    const isTouchSelecting = useTouchSelecting(internalState);
    // The key hint opens under the pointer, and on a tap, which has no hover to wait for.
    const [isHintOpen, setIsHintOpen] = useState(false);

    // Select mode (a tap acts as Ctrl+click) ends when this list's selection has been emptied, or on Escape.
    const hadSelection = useRef(false);
    useEffect(() => {
        if (selectedCount > 0) {
            hadSelection.current = true;
        } else if (hadSelection.current) {
            hadSelection.current = false;
            endTouchSelecting(internalState);
        }
    }, [internalState, selectedCount]);

    useEffect(() => {
        if (!isTouchSelecting) return;

        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || inMessage(event.target)) return;
            // An open menu or dialog takes this Escape for itself (seen before it closes: capture).
            if (document.querySelector('[role="menu"], [role="dialog"]')) return;
            leaveTouchSelecting(internalState);
        };
        window.addEventListener('keydown', onKeyDown, { capture: true });
        return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
    }, [internalState, isTouchSelecting]);

    const handleClearSelection = () => {
        internalState.clearSelected();
    };

    const handleOpenMoreActions = (event: React.MouseEvent<unknown>) => {
        event.preventDefault();
        event.stopPropagation();

        const selectedItems = internalState.getSelected();

        if (selectedItems.length === 0) {
            return;
        }

        ContextMenuController.call({
            cmd: { items: selectedItems as any[], type: (selectedItems[0] as any)._itemType },
            event,
        });
    };

    const isOpen = selectedCount > 0;

    return (
        <AnimatePresence initial={false} mode="sync">
            {isOpen && (
                <motion.div
                    {...animationProps.fadeIn}
                    className={styles.selectionIndicator}
                    style={{ bottom: isListExpanded ? '320px' : '1rem' }}
                >
                    <Group gap="xl" justify="space-between">
                        <Group gap="sm">
                            <Popover
                                offset={20}
                                onChange={setIsHintOpen}
                                opened={isHintOpen}
                                position="top"
                            >
                                <Popover.Target>
                                    <span
                                        className={styles.infoIcon}
                                        onClick={() => setIsHintOpen(true)}
                                        onMouseEnter={() => setIsHintOpen(true)}
                                        onMouseLeave={() => setIsHintOpen(false)}
                                    >
                                        <Icon icon="keyboard" />
                                    </span>
                                </Popover.Target>
                                <Popover.Dropdown>
                                    <Table>
                                        <Table.Tbody>
                                            {controls.map((control) => (
                                                <Table.Tr key={control.label}>
                                                    <Table.Td ta="start">
                                                        {control.control1}
                                                    </Table.Td>
                                                    <Table.Td>+</Table.Td>
                                                    <Table.Td ta="center">
                                                        {control.control2}
                                                    </Table.Td>
                                                    <Table.Td>
                                                        <Text size="xs">{control.label}</Text>
                                                    </Table.Td>
                                                </Table.Tr>
                                            ))}
                                        </Table.Tbody>
                                    </Table>
                                </Popover.Dropdown>
                            </Popover>
                            <Text fw={500} isNoSelect size="sm">
                                {t('common.countSelected', { count: selectedCount })}
                            </Text>
                        </Group>

                        <Group gap="xs">
                            {isTouchSelecting && (
                                <Button
                                    className={styles.doneButton}
                                    onClick={() => leaveTouchSelecting(internalState)}
                                    size="compact-xs"
                                    variant="filled"
                                >
                                    {t('action.doneSelecting')}
                                </Button>
                            )}
                            <ActionIcon
                                aria-label={t('action.clearSelection')}
                                icon="x"
                                iconProps={{ size: 'xl' }}
                                onClick={handleClearSelection}
                                size="xs"
                                variant="subtle"
                            />
                            <ActionIcon
                                aria-label={t('action.moreOptions')}
                                icon="ellipsisHorizontal"
                                iconProps={{ size: 'xl' }}
                                onClick={handleOpenMoreActions}
                                size="xs"
                                variant="subtle"
                            />
                        </Group>
                    </Group>
                </motion.div>
            )}
        </AnimatePresence>
    );
};

/** Menus, dialogs and popovers (the bar's own menu among them) are part of selecting, not a way out. */
const KEEPS_SELECT_MODE =
    '[role="menu"], [role="dialog"], [data-radix-popper-content-wrapper], [data-portal], .mantine-Popover-dropdown';

/**
 * Leaving Select mode (Done, Escape, a press outside the list) puts the rows back as they were: the selection
 * goes with it (owner's walk 2026-12-17: Done left the rows selected, so the mode seemed never to end).
 */
const leaveTouchSelecting = (internalState: ItemListStateActions) => {
    endTouchSelecting(internalState);
    internalState.clearSelected();
};

/**
 * The selection bar is not part of the mouse's list (upstream stopped mounting it); it is mounted only
 * while the touch menu's Select mode is on, so its count and Done are there and the mouse list is as before.
 */
export const TouchSelectBar = ({
    containerRef,
    internalState,
}: {
    /** The list: a press anywhere outside it (and outside a menu, dialog or popover) leaves Select mode. */
    containerRef: RefObject<HTMLDivElement | null>;
    internalState: ItemListStateActions;
}) => {
    const isTouchSelecting = useTouchSelecting(internalState);

    useEffect(() => {
        if (!isTouchSelecting) return;
        const onPointerDown = (event: PointerEvent) => {
            const target = event.target as Element | null;
            if (!target?.closest || containerRef.current?.contains(target)) return;
            if (target.closest(KEEPS_SELECT_MODE)) return;
            leaveTouchSelecting(internalState);
        };
        document.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true });
        return () => document.removeEventListener('pointerdown', onPointerDown, { capture: true });
    }, [containerRef, internalState, isTouchSelecting]);

    // This list has the bar: its touch menu may offer Select, and the mode ends with the list.
    useEffect(() => registerSelectBar(internalState), [internalState]);

    if (!isTouchSelecting) return null;

    return <SelectionDialog internalState={internalState} />;
};
