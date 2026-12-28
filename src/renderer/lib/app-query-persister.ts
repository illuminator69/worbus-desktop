import { del, get, set } from 'idb-keyval';

import { lyricsStore } from '/@/renderer/features/lyrics/store/app-lyrics-store';
import { createThrottledPersister } from '/@/renderer/lib/query-persister';
import { logger } from '/@/renderer/utils/logger';

const setLogged = async (key: IDBValidKey, value: unknown): Promise<void> => {
    try {
        await set(key, value);
    } catch (error) {
        logger.warn('[query cache] could not save the snapshot', { error: String(error) });
        throw error;
    }
};

/** The app's react-query snapshot, IndexedDB key `feishin` (`main.tsx`'s provider). */
export const indexedDbPersister = createThrottledPersister(
    { del, get, set: setLogged },
    'feishin',
    Date.now,
    lyricsStore,
);

/** Write the pending snapshot now (an account change: re-review N5). */
export const flushQueryPersister = (): void => indexedDbPersister.flush();
