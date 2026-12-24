import { t } from 'i18next';
import { useRef, useState } from 'react';

import { ItemListHandle } from '/@/renderer/components/item-list/types';
import { DockedSimilarSongs } from '/@/renderer/features/now-playing/components/docked-similar-songs';
import { PlayQueue } from '/@/renderer/features/now-playing/components/play-queue';
import { PlayQueueListControls } from '/@/renderer/features/now-playing/components/play-queue-list-controls';
import {
    QueueSheetTab,
    QueueSheetTabs,
} from '/@/renderer/features/now-playing/components/queue-sheet-tabs';
import { useOffsetAboveBar } from '/@/renderer/features/player/hooks/use-offset-above-bar';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Popover } from '/@/shared/components/popover/popover';
import { Stack } from '/@/shared/components/stack/stack';
import { useDisclosure } from '/@/shared/hooks/use-disclosure';
import { ItemListKey } from '/@/shared/types/types';

interface PopoverPlayQueueProps {
    onClose?: () => void;
    onToggle?: (e: React.MouseEvent<HTMLButtonElement>) => void;
    opened?: boolean;
}

export const PopoverPlayQueue = ({
    onClose,
    onToggle,
    opened: controlledOpened,
}: PopoverPlayQueueProps = {}) => {
    const queueRef = useRef<ItemListHandle | null>(null);
    const [search, setSearch] = useState<string | undefined>(undefined);
    const [activeTab, setActiveTab] = useState<QueueSheetTab>('queue');

    const [internalOpened, internalHandlers] = useDisclosure(false);

    const opened = controlledOpened !== undefined ? controlledOpened : internalOpened;
    const button = useRef<HTMLButtonElement>(null);
    const offset = useOffsetAboveBar(opened, button);
    const handleClose = onClose ? onClose : internalHandlers.close;
    const handleToggle = onToggle ? onToggle : internalHandlers.toggle;

    return (
        <Popover
            arrowSize={24}
            offset={offset}
            onClose={handleClose}
            opened={opened}
            position="top"
            transitionProps={{
                transition: 'fade',
            }}
            withArrow
        >
            <Popover.Target>
                <ActionIcon
                    icon="arrowUpToLine"
                    iconProps={{
                        size: 'lg',
                    }}
                    onClick={handleToggle}
                    ref={button}
                    size="sm"
                    tooltip={{
                        label: t('player.viewQueue'),
                        openDelay: 0,
                    }}
                    variant="subtle"
                />
            </Popover.Target>
            <Popover.Dropdown h="600px" mah="80dvh" opacity={0.95} p="xs" w="560px">
                <Stack gap={0} h="100%" w="100%">
                    <QueueSheetTabs activeTab={activeTab} onChange={setActiveTab} />
                    {activeTab === 'queue' ? (
                        <>
                            <PlayQueueListControls
                                handleSearch={setSearch}
                                searchTerm={search}
                                tableRef={queueRef}
                                type={ItemListKey.SIDE_QUEUE}
                            />
                            <PlayQueue
                                listKey={ItemListKey.SIDE_QUEUE}
                                ref={queueRef}
                                searchTerm={search}
                            />
                        </>
                    ) : (
                        <DockedSimilarSongs />
                    )}
                </Stack>
            </Popover.Dropdown>
        </Popover>
    );
};
