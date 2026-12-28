import {
    type DehydratedState,
    hashKey,
    hydrate,
    type Query,
    type QueryClient,
} from '@tanstack/react-query';

/**
 * Saved lyrics, one record per song, apart from the react-query snapshot (2026-12-28).
 *
 * They used to live in the snapshot, which is one IndexedDB value: 3,112 songs made it 11 MB, all of
 * it in memory and all of it written again for any change. Here a change writes its own song only,
 * and a song is read when it is played. Pure apart from the backend handed in
 * (`lyrics-store.harness.ts`); `app-lyrics-store.ts` wires it to IndexedDB.
 */

/** A read that takes longer than this is given up and the lyrics are fetched. */
const READ_TIMEOUT_MS = 2_000;

export interface LyricsBackend {
    /** Forget one server's lyrics, or all of them. */
    clear: (serverId?: string) => Promise<void>;
    getStaleAt: () => Promise<number>;
    /** One transaction. */
    putMany: (entries: [LyricsKey, LyricsRecord][]) => Promise<void>;
    readMany: (keys: LyricsKey[]) => Promise<(LyricsRecord | undefined)[]>;
    setStaleAt: (at: number) => Promise<void>;
}

export type LyricsKey = [serverId: string, songId: string];

export interface LyricsRecord {
    data: unknown;
    /** The query was marked out of date when this was saved: show it, and fetch again. */
    invalidated: boolean;
    updatedAt: number;
}

type SavedQuery = DehydratedState['queries'][number];

/** `queryKeys.songs.lyrics(serverId, { songId })`, or null for any other key. */
export const lyricsKeyOf = (queryKey: readonly unknown[]): LyricsKey | null => {
    const [serverId, song, lyrics, select, query] = queryKey;
    const songId = (query as undefined | { songId?: unknown })?.songId;
    if (song !== 'song' || lyrics !== 'lyrics' || select !== 'select') return null;
    if (typeof serverId !== 'string' || typeof songId !== 'string') return null;
    return serverId && songId ? [serverId, songId] : null;
};

/** The listener picked these lyrics, moved them in time, chose a layer or removed them. */
const hasChoice = (data: unknown): boolean => {
    const { overrideSelection, selectedOffsetMs, suppressRemoteAuto } = data as {
        overrideSelection?: unknown;
        selectedOffsetMs?: null | number;
        suppressRemoteAuto?: boolean;
    };
    return Boolean(overrideSelection) || selectedOffsetMs != null || Boolean(suppressRemoteAuto);
};

/**
 * The choice to save with a fetched answer: the cache's at the end of the fetch, not at its start,
 * since it may have been made (or read from disk) in between. `asked` is the pick that was fetched.
 */
export const latestChoice = <Pick extends { id: string }, Text>(
    latest:
        | undefined
        | {
              overrideData: null | Text;
              overrideSelection: null | Pick;
              selectedOffsetMs: null | number;
              suppressRemoteAuto: boolean;
          },
    asked: null | Pick,
    fetched: null | Text,
) => {
    const overrideSelection = latest?.overrideSelection ?? null;
    const samePick = overrideSelection?.id === asked?.id;
    return {
        overrideData: samePick ? fetched : (latest?.overrideData ?? null),
        overrideSelection,
        selectedOffsetMs: latest?.selectedOffsetMs ?? null,
        suppressRemoteAuto: latest?.suppressRemoteAuto ?? false,
    };
};

/** A choice beats an answer without one, whatever their ages: only the choice cannot be fetched. */
const preferred = (a: LyricsRecord, b: LyricsRecord): LyricsRecord => {
    if (hasChoice(a.data) !== hasChoice(b.data)) return hasChoice(a.data) ? a : b;
    return b.updatedAt > a.updatedAt ? b : a;
};

const recordOf = ({ state }: SavedQuery): LyricsRecord | null => {
    const { data, dataUpdatedAt: updatedAt, isInvalidated: invalidated } = state;
    return typeof data === 'object' && data !== null ? { data, invalidated, updatedAt } : null;
};

export const createLyricsStore = ({
    backend,
    now = Date.now,
    onError,
    timeoutMs = READ_TIMEOUT_MS,
}: {
    backend: LyricsBackend;
    now?: () => number;
    onError: (what: string, error: unknown) => void;
    timeoutMs?: number;
}) => {
    /** What is on disk, by the identity of the answer: the `invalidated` flag saved with it. */
    const saved = new WeakMap<object, boolean>();
    /** Lyrics of an old snapshot that could not be saved here; the snapshot keeps them. */
    let heldBack: SavedQuery[] = [];
    /** Songs whose record could not be read: it may hold a choice, so only a choice replaces it. */
    const unread = new Set<string>();
    /** How often the lyrics were cleared: a read from before that must not bring them back. */
    let clears = 0;
    /** The old snapshot has been looked through; before that "nothing saved" means nothing. */
    let settle = () => {};
    const settled = new Promise<void>((resolve) => (settle = resolve));

    const save = (query: Query): void => {
        const key = lyricsKeyOf(query.queryKey);
        const { data, dataUpdatedAt, isInvalidated } = query.state;
        if (!key || typeof data !== 'object' || data === null) return;
        if (saved.get(data) === isInvalidated) return;
        if (unread.has(key.join('/')) && !hasChoice(data)) return;
        saved.set(data, isInvalidated);
        backend
            .putMany([[key, { data, invalidated: isInvalidated, updatedAt: dataUpdatedAt }]])
            .catch((error) => {
                saved.delete(data);
                onError('save', error);
            });
    };

    const read = async (key: LyricsKey): Promise<LyricsRecord | undefined> => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        const timeout = new Promise<never>((_resolve, reject) => {
            timer = setTimeout(() => reject(new Error('timed out')), timeoutMs);
        });
        try {
            const [[stored], staleAt] = await Promise.race([
                Promise.all([backend.readMany([key]), backend.getStaleAt()]),
                timeout,
            ]);
            const held = heldBack.find(
                ({ queryKey }) => lyricsKeyOf(queryKey)?.join('/') === key.join('/'),
            );
            const kept = held && recordOf(held);
            const record = stored && kept ? preferred(stored, kept) : (kept ?? stored);
            if (!record) return undefined;
            return {
                ...record,
                invalidated: record.invalidated || record.updatedAt <= staleAt,
            };
        } finally {
            clearTimeout(timer);
        }
    };

    return {
        /**
         * Take over the lyrics of an old snapshot. False when they could not be saved; they are then
         * {@link held} so that the snapshot keeps them for the next launch.
         */
        adopt: async (queries: SavedQuery[]): Promise<boolean> => {
            const entries = queries.flatMap((query): [LyricsKey, LyricsRecord][] => {
                const key = lyricsKeyOf(query.queryKey);
                const record = recordOf(query);
                return key && record ? [[key, record]] : [];
            });
            try {
                // Both exist after a rollback to a version that wrote the snapshot.
                const existing = await backend.readMany(entries.map(([key]) => key));
                const wanted = entries.filter(([, record], i) => {
                    const stored = existing[i];
                    return !stored || preferred(stored, record) === record;
                });
                if (wanted.length > 0) await backend.putMany(wanted);
                heldBack = [];
                return true;
            } catch (error) {
                heldBack = queries;
                onError('adopt', error);
                return false;
            }
        },
        clear: async (serverId?: string): Promise<void> => {
            heldBack = serverId ? heldBack.filter(({ queryKey }) => queryKey[0] !== serverId) : [];
            unread.clear();
            clears += 1;
            await backend.clear(serverId).catch((error) => onError('clear', error));
        },
        /** Save every lyrics answer and mark that changes from here on. Returns the way to stop. */
        follow: (client: QueryClient): (() => void) =>
            client.getQueryCache().subscribe((event) => {
                if (event.type === 'updated') save(event.query);
            }),
        held: (): SavedQuery[] => heldBack,
        /** Everything saved so far is out of date: shown when next played, and fetched again. */
        markStale: (): Promise<void> =>
            backend.setStaleAt(now()).catch((error) => onError('mark', error)),
        owns: ({ queryKey }: { queryKey: readonly unknown[] }): boolean =>
            lyricsKeyOf(queryKey) !== null,
        /**
         * Put a song's saved lyrics into the cache, unless it holds an answer already. Waits for
         * {@link settled}. When they cannot be read the page goes on without them.
         */
        restore: async (client: QueryClient, serverId: string, songId: string): Promise<void> => {
            const queryKey = [serverId, 'song', 'lyrics', 'select', { songId }];
            if (client.getQueryData(queryKey) !== undefined) return;
            await settled;
            const id = `${serverId}/${songId}`;
            const clearsBefore = clears;
            let record: LyricsRecord | undefined;
            try {
                record = await read([serverId, songId]);
                unread.delete(id);
            } catch (error) {
                unread.add(id);
                onError('read', error);
            }
            if (!record || clears !== clearsBefore) return;
            saved.set(record.data as object, record.invalidated);
            // `hydrate` leaves a newer answer alone, and fills a query that is already mounted.
            hydrate(client, {
                mutations: [],
                queries: [
                    {
                        queryHash: hashKey(queryKey),
                        queryKey,
                        state: {
                            data: record.data,
                            dataUpdateCount: 1,
                            dataUpdatedAt: record.updatedAt,
                            error: null,
                            errorUpdateCount: 0,
                            errorUpdatedAt: 0,
                            fetchFailureCount: 0,
                            fetchFailureReason: null,
                            fetchMeta: null,
                            fetchStatus: 'idle',
                            isInvalidated: record.invalidated,
                            status: 'success',
                        },
                    },
                ],
            } satisfies DehydratedState);
        },
        /** The old snapshot was read, and what lyrics it had are here (or {@link held}). */
        settled: (): void => settle(),
    };
};
