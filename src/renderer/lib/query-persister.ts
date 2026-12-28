import type { DehydratedState } from '@tanstack/react-query';
import type { PersistedClient, Persister } from '@tanstack/react-query-persist-client';

import {
    isLbBotQueryKey,
    shouldPersistLbBotQuery,
} from '../features/lbbot/utils/persisted-queries.ts';

/**
 * The react-query snapshot in IndexedDB (moved out of `main.tsx` so the account follower can flush
 * it, Worbus P2 re-review N5). Pure apart from the store handed in, so `query-persister.harness.ts`
 * runs it.
 *
 * navi-connect (Q-010): `persistQueryClientSubscribe` calls `persistClient` on EVERY
 * QueryCache/MutationCache 'added'/'removed'/'updated' event with no throttle of its own -
 * `@tanstack/react-query-persist-client` 5.x dropped v4's `throttleTime` option entirely - and each
 * call structured-clones and writes the WHOLE dehydrated cache to IndexedDB, which the lb-bot reads
 * turn into a burst on ordinary scrolling. Throttled here instead, at the persister boundary: at
 * most one write per PERSIST_THROTTLE_MS, leading edge fires immediately so a single change still
 * lands promptly. `flush()` writes the pending snapshot now.
 *
 * Most of those events are about queries that are not in the snapshot, so a snapshot that says what
 * the disk already holds is not written at all (2026-12-28: the throttle alone still let the same
 * 11 MB be written up to once a second, 46 GB in a day).
 */
export const PERSIST_THROTTLE_MS = 1_000;

export interface SnapshotStore {
    del: (key: IDBValidKey) => Promise<void>;
    get: <T>(key: IDBValidKey) => Promise<T | undefined>;
    set: (key: IDBValidKey, value: unknown) => Promise<void>;
}

/** Who keeps the queries that used to be in the snapshot (lyrics: `lyrics-store.ts`). */
export interface SnapshotTenant {
    /** Take them over; false when they could not be saved. */
    adopt: (queries: SavedQuery[]) => Promise<boolean>;
    /** Those that could not be, which every snapshot goes on carrying. */
    held: () => SavedQuery[];
    owns: (query: SavedQuery) => boolean;
    /** The snapshot was looked through, or could not be read. */
    settled: () => void;
}

type SavedQuery = DehydratedState['queries'][number];

/** The same entries with the same answers. Every snapshot is a new object, its answers are not. */
const sameSnapshot = (a: PersistedClient, b: PersistedClient): boolean => {
    const { mutations, queries } = a.clientState;
    const other = b.clientState;
    return (
        a.buster === b.buster &&
        mutations.length === other.mutations.length &&
        mutations.every((mutation, i) => mutation.state === other.mutations[i].state) &&
        queries.length === other.queries.length &&
        queries.every((query, i) => {
            const { queryHash, state } = other.queries[i];
            return (
                query.queryHash === queryHash &&
                query.state.data === state.data &&
                query.state.dataUpdatedAt === state.dataUpdatedAt &&
                query.state.isInvalidated === state.isInvalidated &&
                query.state.status === state.status
            );
        })
    );
};

export const createThrottledPersister = (
    store: SnapshotStore,
    idbValidKey: IDBValidKey = 'reactQuery',
    now: () => number = Date.now,
    tenant?: SnapshotTenant,
): Persister & { flush: () => void } => {
    let lastWriteAt = Number.NEGATIVE_INFINITY;
    let pending: null | PersistedClient = null;
    let timer: null | ReturnType<typeof setTimeout> = null;
    /** What the disk holds, as far as is known; null after a failed write. */
    let onDisk: null | PersistedClient = null;

    const withHeld = (client: PersistedClient): PersistedClient => {
        const held = tenant?.held() ?? [];
        if (held.length === 0) return client;
        const { mutations, queries } = client.clientState;
        return { ...client, clientState: { mutations, queries: [...queries, ...held] } };
    };

    const flush = () => {
        if (timer !== null) {
            clearTimeout(timer);
            timer = null;
        }
        if (!pending) return;
        const client = withHeld(pending);
        pending = null;
        if (onDisk && sameSnapshot(client, onDisk)) return;
        lastWriteAt = now();
        onDisk = client;
        store.set(idbValidKey, client).catch(() => {
            if (onDisk === client) onDisk = null;
        });
    };

    return {
        flush,
        persistClient: async (client: PersistedClient) => {
            pending = client;
            const elapsed = now() - lastWriteAt;
            if (elapsed >= PERSIST_THROTTLE_MS) {
                flush();
            } else if (timer === null) {
                timer = setTimeout(flush, PERSIST_THROTTLE_MS - elapsed);
            }
        },
        removeClient: async () => {
            if (timer !== null) {
                clearTimeout(timer);
                timer = null;
            }
            pending = null;
            onDisk = null;
            await store.del(idbValidKey);
        },
        restoreClient: async () => {
            try {
                let client = await store.get<PersistedClient>(idbValidKey);
                const moving = tenant
                    ? client?.clientState?.queries?.filter(tenant.owns)
                    : undefined;
                if (client && tenant && moving?.length) {
                    const { mutations, queries } = client.clientState;
                    const rest = queries.filter((query) => !tenant.owns(query));
                    const trimmed = { ...client, clientState: { mutations, queries: rest } };
                    // Saved there first, then dropped here: a crash between the two only repeats it.
                    const moved = await tenant.adopt(moving);
                    const kept =
                        moved &&
                        (await store.set(idbValidKey, trimmed).then(
                            () => true,
                            () => false,
                        ));
                    client = trimmed;
                    onDisk = kept ? trimmed : null;
                } else {
                    onDisk = client ?? null;
                }
                // navi-connect: lb-bot entries are bounded by age on the way back in too - `maxAge`
                // is Infinity, and the snapshot's own filter only ran when it was written.
                if (client?.clientState?.queries) {
                    const { mutations, queries } = client.clientState;
                    client = {
                        ...client,
                        clientState: {
                            mutations,
                            queries: queries.filter(
                                (query) =>
                                    !isLbBotQueryKey(query.queryKey) ||
                                    shouldPersistLbBotQuery(query),
                            ),
                        },
                    };
                }
                return client;
            } finally {
                tenant?.settled();
            }
        },
    };
};
