import { sendHubAct } from '/@/renderer/features/hub/utils/remote-queue';
import { restartQueueSession } from '/@/renderer/features/player/utils/saved-queue-source';
import { useHubStore, useSavedQueuesStore } from '/@/renderer/store';

/**
 * Takes saved queues out of the history, here and on every device. Local first (instant, and it
 * covers rows the hub has not been told about yet), then the hub, which tombstones each: a removal
 * that stayed local came back whole with the next broadcast. Removing the record the live queue
 * publishes into leaves that queue homeless, so it starts a new session and appears under a new card.
 */
export const removeSavedQueues = (ids: readonly string[]) => {
    const live = useHubStore.getState().savedQueueId;
    const { remove } = useSavedQueuesStore.getState().actions;
    for (const id of ids) {
        remove(id);
        sendHubAct('deleteSavedQueue', { id });
    }
    if (live && ids.includes(live)) restartQueueSession();
};
