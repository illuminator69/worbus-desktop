import { useEffect, useState, useSyncExternalStore } from 'react';

import { PageBox, useCloseWithPage } from '/@/renderer/features/page-box/page-box';
import { pageBoxes } from '/@/renderer/features/page-box/page-boxes';
import { useRestoreSavedQueue } from '/@/renderer/features/player/hooks/use-saved-queues';
import {
    type QueueAsk,
    SavedQueueView,
} from '/@/renderer/features/saved-queues/components/saved-queue-view';
import { readQueueBoxView } from '/@/renderer/features/saved-queues/utils/queue-box-view';
import {
    savedQueueSubtitle,
    savedQueueTitle,
} from '/@/renderer/features/saved-queues/utils/saved-queue-format';
import { SavedQueue } from '/@/renderer/store';

/** The box under a grid of saved-queue cards: one queue at a time, the one last asked for. */
export const SavedQueueBox = ({
    boxKey,
    entries,
    serverId,
}: {
    boxKey: string;
    entries: readonly SavedQueue[];
    serverId: string;
}) => {
    useCloseWithPage(boxKey);
    const view = useSyncExternalStore(pageBoxes.subscribe, () => pageBoxes.viewOf(boxKey));
    const id = readQueueBoxView(view)?.id;
    const live = entries.find((entry) => entry.id === id);
    // A box folding away keeps what it had, also when its queue is what went.
    const [kept, setKept] = useState<null | { entry: SavedQueue; view: string }>(null);
    if (live && (kept?.entry !== live || kept.view !== view)) setKept({ entry: live, view });
    const gone = view !== '' && !live;
    useEffect(() => {
        if (!gone) return;
        // Focus that was in the box goes back to the card; anywhere else it stays.
        const inside = document.activeElement?.closest<HTMLElement>('[data-page-box]');
        pageBoxes.close(boxKey, inside?.dataset.pageBox === boxKey);
    }, [boxKey, gone]);

    return (
        <PageBox
            boxKey={boxKey}
            stage={kept?.view}
            sub={kept && savedQueueSubtitle(kept.entry, false)}
            title={kept ? savedQueueTitle(kept.entry) : ''}
        >
            {kept && (
                <BoxBody
                    entry={kept.entry}
                    key={kept.view}
                    onClose={() => pageBoxes.close(boxKey)}
                    saving={!!readQueueBoxView(kept.view)?.saving}
                    serverId={serverId}
                />
            )}
        </PageBox>
    );
};

const BoxBody = ({
    entry,
    onClose,
    saving,
    serverId,
}: {
    entry: SavedQueue;
    onClose: () => void;
    saving: boolean;
    serverId: string;
}) => {
    const { isRestoring, restore } = useRestoreSavedQueue();
    const [ask, setAsk] = useState<QueueAsk>({ saving, songs: !saving });
    return (
        <SavedQueueView
            ask={ask}
            entry={entry}
            isRestoring={isRestoring}
            onAsk={setAsk}
            onClose={onClose}
            onResume={() => void restore(entry)}
            serverId={serverId}
        />
    );
};
