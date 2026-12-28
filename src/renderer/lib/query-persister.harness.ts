import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { createThrottledPersister, PERSIST_THROTTLE_MS } from './query-persister.ts';

/**
 * Worbus P2 re-review N5:  node --test src/renderer/lib/query-persister.harness.ts
 *
 * An account change removes every lb-bot answer (R28); the persister rewrites the snapshot on the
 * 'removed' events but at most once a second, so for up to a second the disk still held the old
 * account's answers. The follower flushes it at once.
 */

const client = (tag: string) => ({
    buster: tag,
    clientState: { mutations: [], queries: [] },
    timestamp: 0,
});

test('an account change writes the snapshot without waiting for the throttle', async () => {
    const writes: string[] = [];
    let clock = 10_000;
    const persister = createThrottledPersister(
        {
            del: async () => undefined,
            get: async () => undefined,
            set: async (_key, value) => {
                writes.push((value as { buster: string }).buster);
            },
        },
        'feishin',
        () => clock,
    );
    await persister.persistClient(client('owner') as never);
    assert.deepEqual(writes, ['owner'], 'the leading edge writes at once');
    clock += 100;
    await persister.persistClient(client('without-lbbot') as never);
    assert.deepEqual(writes, ['owner'], 'throttled');
    persister.flush();
    assert.deepEqual(writes, ['owner', 'without-lbbot'], 'flushed now, not in a second');
    // The throttle's timer is gone with it: nothing is written twice.
    await new Promise((resolve) => setTimeout(resolve, PERSIST_THROTTLE_MS + 50));
    assert.deepEqual(writes, ['owner', 'without-lbbot']);

    const actions = readFileSync(
        new URL('../features/hub/utils/hub-signin-actions.ts', import.meta.url),
        'utf8',
    );
    // After the removal's batched cache notifications (a 0 ms timer) have reached the persister.
    assert.match(
        actions,
        /queryClient\.removeQueries\(\{ queryKey: \['lbbot'\] \}\);\s*(?:\/\/[^\n]*\n\s*)*setTimeout\(flushQueryPersister, 0\);/,
    );
    const main = readFileSync(new URL('../main.tsx', import.meta.url), 'utf8');
    assert.match(main, /persister: indexedDbPersister,/);
    assert.doesNotMatch(main, /function createIDBPersister/);
});

/**
 * 2026-12-28: the snapshot (11 MB, nearly all lyrics) was written again on every cache event, 46 GB a
 * day, with nothing in it changed.
 */
type Row = {
    data: object;
    hash: string;
    invalidated?: boolean;
    key?: unknown[];
    updatedAt?: number;
};

const snapshot = (rows: Row[], timestamp = 0) => ({
    buster: 'feishin',
    clientState: {
        mutations: [],
        queries: rows.map(({ data, hash, invalidated = false, key, updatedAt = 1 }) => ({
            dehydratedAt: timestamp,
            queryHash: hash,
            queryKey: key ?? ['lbbot', hash],
            state: {
                data,
                dataUpdatedAt: updatedAt,
                errorUpdatedAt: 0,
                fetchStatus: 'idle',
                isInvalidated: invalidated,
                status: 'success',
            },
        })),
    },
    timestamp,
});

const recording = (stored?: unknown) => {
    const writes: any[] = [];
    let clock = 10_000;
    return {
        now: () => (clock += PERSIST_THROTTLE_MS),
        store: {
            del: async () => undefined,
            get: async () => stored as never,
            set: async (_key: IDBValidKey, value: unknown) => {
                writes.push(value);
            },
        },
        writes,
    };
};

test('a snapshot with nothing changed in it is not written', async () => {
    const { now, store, writes } = recording();
    const persister = createThrottledPersister(store, 'feishin', now);
    const data = { a: 1 };
    await persister.persistClient(snapshot([{ data, hash: 'a' }], 1) as never);
    for (let i = 2; i < 20; i += 1) {
        await persister.persistClient(snapshot([{ data, hash: 'a' }], i) as never);
    }
    assert.equal(writes.length, 1);
});

test('new data, a newer answer, a mark, an addition and a removal are each written', async () => {
    const { now, store, writes } = recording();
    const persister = createThrottledPersister(store, 'feishin', now);
    const data = { a: 1 };
    const steps: Row[][] = [
        [{ data, hash: 'a' }],
        [{ data: { a: 2 }, hash: 'a' }],
        [{ data, hash: 'a' }],
        [{ data, hash: 'a', updatedAt: 2 }],
        [{ data, hash: 'a', invalidated: true, updatedAt: 2 }],
        [
            { data, hash: 'a', invalidated: true, updatedAt: 2 },
            { data, hash: 'b' },
        ],
        [{ data, hash: 'b' }],
        [],
    ];
    for (const rows of steps) await persister.persistClient(snapshot(rows) as never);
    assert.equal(writes.length, steps.length);
});

test('a change that is undone before the throttle ends leaves the disk alone', async () => {
    const { store, writes } = recording();
    const persister = createThrottledPersister(store, 'feishin', () => 10_000);
    const data = { a: 1 };
    await persister.persistClient(snapshot([{ data, hash: 'a' }]) as never);
    await persister.persistClient(snapshot([{ data: {}, hash: 'a' }]) as never);
    await persister.persistClient(snapshot([{ data, hash: 'a' }]) as never);
    persister.flush();
    assert.equal(writes.length, 1);
});

test('a write that failed is made again', async () => {
    const { now, store, writes } = recording();
    let broken = true;
    const persister = createThrottledPersister(
        {
            ...store,
            set: async (key, value) => {
                if (broken) throw new Error('quota');
                return store.set(key, value);
            },
        },
        'feishin',
        now,
    );
    const rows = [{ data: { a: 1 }, hash: 'a' }];
    await persister.persistClient(snapshot(rows) as never);
    await new Promise((resolve) => setTimeout(resolve, 0));
    broken = false;
    await persister.persistClient(snapshot(rows) as never);
    assert.equal(writes.length, 1);
});

test('what was restored counts as written', async () => {
    const data = { variants: [1] };
    const key = ['lbbot', 'album-releases', 'x'];
    const row = { data, hash: 'a', key, updatedAt: Date.now() };
    const { now, store, writes } = recording(snapshot([row]));
    const persister = createThrottledPersister(store, 'feishin', now);
    const client = await persister.restoreClient();
    assert.equal(client?.clientState.queries.length, 1);
    await persister.persistClient(snapshot([row], 5) as never);
    assert.equal(writes.length, 0);
});

const lyricRow = {
    data: { text: 'la' },
    hash: 'lyric',
    key: ['s', 'song', 'lyrics', 'select', {}],
};
const lbRow = () => ({
    data: { variants: [1] },
    hash: 'a',
    key: ['lbbot', 'album-releases', 'x'],
    updatedAt: Date.now(),
});
const isLyric = (query: { queryKey: readonly unknown[] }) => query.queryKey[1] === 'song';

test('lyrics in an old snapshot move out before the snapshot is trimmed', async () => {
    const { now, store, writes } = recording(snapshot([lyricRow, lbRow()]));
    const adopted: string[] = [];
    const settled: number[] = [];
    const persister = createThrottledPersister(store, 'feishin', now, {
        adopt: async (queries) => {
            assert.equal(writes.length, 0, 'the old snapshot is still whole');
            adopted.push(...queries.map((query) => query.queryHash));
            return true;
        },
        held: () => [],
        owns: isLyric,
        settled: () => settled.push(writes.length),
    });
    const client = await persister.restoreClient();
    assert.deepEqual(adopted, ['lyric']);
    assert.equal(settled.length, 1, 'said once it is over');
    assert.deepEqual(
        client?.clientState.queries.map((query) => query.queryHash),
        ['a'],
    );
    assert.equal(writes.length, 1);
    assert.equal(writes[0].clientState.queries.length, 1);
});

test('lyrics that could not move stay in every snapshot', async () => {
    const old = snapshot([lyricRow, lbRow()]);
    const { now, store, writes } = recording(old);
    let held = [old.clientState.queries[0]];
    const persister = createThrottledPersister(store, 'feishin', now, {
        adopt: async () => false,
        held: () => held as never,
        owns: isLyric,
        settled: () => undefined,
    });
    await persister.restoreClient();
    assert.equal(writes.length, 0);
    await persister.persistClient(snapshot([{ data: {}, hash: 'new' }]) as never);
    assert.deepEqual(
        writes[0].clientState.queries.map((query: any) => query.queryHash),
        ['new', 'lyric'],
    );
    held = [];
    await persister.persistClient(snapshot([{ data: {}, hash: 'newer' }]) as never);
    assert.equal(writes[1].clientState.queries.length, 1);
});

test('an old snapshot that could not be trimmed is written at the next chance', async () => {
    const { now, store, writes } = recording(snapshot([lyricRow]));
    let broken = true;
    const persister = createThrottledPersister(
        {
            ...store,
            set: async (key, value) => {
                if (broken) throw new Error('quota');
                return store.set(key, value);
            },
        },
        'feishin',
        now,
        { adopt: async () => true, held: () => [], owns: isLyric, settled: () => undefined },
    );
    await persister.restoreClient();
    broken = false;
    await persister.persistClient(snapshot([]) as never);
    assert.equal(writes.length, 1, 'the lyrics would come back from it otherwise');
});

test('the tenant is told it is over with nothing to take over, and when the read fails', async () => {
    let told = 0;
    const tenant = {
        adopt: async () => true,
        held: () => [],
        owns: isLyric,
        settled: () => (told += 1),
    };
    const { now, store } = recording();
    await createThrottledPersister(store, 'feishin', now, tenant).restoreClient();
    assert.equal(told, 1);
    const failing = {
        ...store,
        get: async () => {
            throw new Error('no database');
        },
    };
    await assert.rejects(createThrottledPersister(failing, 'feishin', now, tenant).restoreClient());
    assert.equal(told, 2);
});
