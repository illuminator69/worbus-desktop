/**
 * Saving a queue as a playlist is two requests, and the line that asked for it can be folded away
 * between them. What was reached is kept here per queue, so a playlist that was made without its songs
 * is filled by the next save of that queue, never made a second time.
 */

export interface QueueSave {
    busy: boolean;
    /** The playlist that was made, and the songs meant for it. */
    made: null | { id: string; songs: readonly string[] };
    name: string;
    /** Why the last try failed. */
    problem: null | string;
}

export interface QueueSaveServer {
    add: (playlistId: string, songs: readonly string[]) => Promise<unknown>;
    /** Asked before a second try: the first answer may have been lost, or the playlist deleted. */
    look: (playlistId: string) => Promise<'empty' | 'filled' | 'gone'>;
    make: (name: string) => Promise<string>;
}

export const createQueueSaves = () => {
    const saves = new Map<string, QueueSave>();
    const listeners = new Set<() => void>();
    const put = (queueId: string, save: null | QueueSave) => {
        if (save) saves.set(queueId, save);
        else saves.delete(queueId);
        for (const listener of listeners) listener();
    };
    return {
        /** Cancelled: a failure with nothing made has nothing to come back to. */
        forget: (queueId: string) => {
            const save = saves.get(queueId);
            if (save && !save.busy && !save.made) put(queueId, null);
        },
        get: (queueId: string): null | QueueSave => saves.get(queueId) ?? null,
        /** How many songs went in, the failure, or null when that queue is already being saved. */
        save: async (
            queueId: string,
            name: string,
            songs: readonly string[],
            server: QueueSaveServer,
        ): Promise<null | number | QueueSave> => {
            const before = saves.get(queueId);
            if (before?.busy) return null;
            let made = before?.made ?? null;
            put(queueId, { busy: true, made, name, problem: null });
            try {
                const found = made ? await server.look(made.id) : 'gone';
                if (!made || found === 'gone') {
                    made = null;
                    made = { id: await server.make(name), songs };
                    put(queueId, { busy: true, made, name, problem: null });
                }
                if (found !== 'filled') await server.add(made.id, made.songs);
                put(queueId, null);
                return made.songs.length;
            } catch (error) {
                const failed = { busy: false, made, name, problem: (error as Error).message };
                put(queueId, failed);
                return failed;
            }
        },
        subscribe: (listener: () => void) => {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
    };
};

/** The app's one store. */
export const queueSaves = createQueueSaves();
