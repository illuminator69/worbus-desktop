import { createStore, get, getMany, promisifyRequest, set, setMany, UseStore } from 'idb-keyval';

import {
    createLyricsStore,
    type LyricsBackend,
    type LyricsRecord,
} from '/@/renderer/features/lyrics/store/lyrics-store';
import { queryClient } from '/@/renderer/lib/react-query';
import { logger } from '/@/renderer/utils/logger';

/** When the lists were last refreshed. Song keys are arrays, so a string cannot be one. */
const STALE_AT_KEY = '$staleAt';

let idb: undefined | UseStore;
const db = () => (idb ??= createStore('lyrics', 'lyrics'));

const backend: LyricsBackend = {
    clear: (serverId) =>
        db()('readwrite', (store) => {
            // Every [serverId, songId]: an array sorts after any string.
            if (serverId) store.delete(IDBKeyRange.bound([serverId], [serverId, []]));
            else store.clear();
            return promisifyRequest(store.transaction);
        }),
    getStaleAt: async () => (await get<number>(STALE_AT_KEY, db())) ?? 0,
    putMany: (entries) => setMany(entries, db()),
    readMany: (keys) => getMany<LyricsRecord | undefined>(keys, db()),
    setStaleAt: (at) => set(STALE_AT_KEY, at, db()),
};

export const lyricsStore = createLyricsStore({
    backend,
    onError: (what, error) => logger.warn(`[lyrics] ${what} failed`, { error: String(error) }),
});

/** Forget one server's saved lyrics, or all of them. */
export const clearSavedLyrics = (serverId?: string): Promise<void> => lyricsStore.clear(serverId);

/** After a refresh of everything: saved lyrics are fetched again when next played. */
export const markSavedLyricsStale = (): Promise<void> => lyricsStore.markStale();

export const restoreSavedLyrics = (serverId: string, songId: string): Promise<void> =>
    lyricsStore.restore(queryClient, serverId, songId);

lyricsStore.follow(queryClient);
