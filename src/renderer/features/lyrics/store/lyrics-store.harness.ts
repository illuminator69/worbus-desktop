import { QueryClient } from '@tanstack/react-query';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

import {
    createLyricsStore,
    latestChoice,
    type LyricsBackend,
    type LyricsRecord,
} from './lyrics-store.ts';

/** node --test src/renderer/features/lyrics/store/lyrics-store.harness.ts */

const keyOf = (songId: string, serverId = 'srv') =>
    [serverId, 'song', 'lyrics', 'select', { songId }] as const;
const lyric = (text: string, extra: object = {}) => ({ overrideSelection: null, text, ...extra });

const memoryBackend = () => {
    const rows = new Map<string, LyricsRecord>();
    const puts: string[] = [];
    let staleAt = 0;
    const id = (serverId: string, songId: string) => `${serverId}/${songId}`;
    const backend: LyricsBackend = {
        clear: async (serverId) => {
            for (const key of [...rows.keys()]) {
                if (!serverId || key.startsWith(`${serverId}/`)) rows.delete(key);
            }
        },
        getStaleAt: async () => staleAt,
        putMany: async (entries) => {
            for (const [[serverId, songId], record] of entries) {
                puts.push(id(serverId, songId));
                rows.set(id(serverId, songId), record);
            }
        },
        readMany: async (keys) => keys.map(([serverId, songId]) => rows.get(id(serverId, songId))),
        setStaleAt: async (at) => {
            staleAt = at;
        },
    };
    return { backend, puts, rows };
};

const setUp = (
    backend: LyricsBackend,
    {
        settled = true,
        ...options
    }: { now?: () => number; settled?: boolean; timeoutMs?: number } = {},
) => {
    const errors: string[] = [];
    const client = new QueryClient();
    const store = createLyricsStore({
        backend,
        onError: (what) => errors.push(what),
        ...options,
    });
    const stop = store.follow(client);
    if (settled) store.settled();
    return { client, errors, stop, store };
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

test('a change writes that one song, and other queries write nothing', async () => {
    const { backend, puts, rows } = memoryBackend();
    const { client } = setUp(backend);
    client.setQueryData(keyOf('a'), lyric('a'));
    client.setQueryData(keyOf('b'), lyric('b'));
    client.setQueryData(['srv', 'songs', 'list'], [1, 2, 3]);
    client.setQueryData(['song', 'lyrics', 'remote', { remoteSongId: '1' }], 'x');
    await settle();
    assert.deepEqual(puts, ['srv/a', 'srv/b']);
    client.setQueryData(keyOf('a'), lyric('a', { selectedOffsetMs: 250 }));
    await settle();
    assert.deepEqual(puts, ['srv/a', 'srv/b', 'srv/a']);
    assert.equal((rows.get('srv/a')?.data as any).selectedOffsetMs, 250);
});

test('a saved song comes back in a new session, fresh, and is not written again', async () => {
    const { backend, puts } = memoryBackend();
    const first = setUp(backend);
    first.client.setQueryData(keyOf('a'), lyric('a', { overrideSelection: { id: 'mine' } }));
    await settle();
    first.stop();
    const next = setUp(backend);
    await next.store.restore(next.client, 'srv', 'a');
    await settle();
    const state = next.client.getQueryState<any>(keyOf('a'));
    assert.equal(state?.data.overrideSelection.id, 'mine');
    assert.equal(state?.isInvalidated, false);
    assert.equal(state?.fetchStatus, 'idle');
    assert.deepEqual(puts, ['srv/a']);
});

test('a restore fills a query the page has already mounted', async () => {
    const { backend } = memoryBackend();
    const first = setUp(backend);
    first.client.setQueryData(keyOf('a'), lyric('a'));
    await settle();
    const next = setUp(backend);
    next.client.getQueryCache().build(next.client, { queryKey: keyOf('a') });
    assert.equal(next.client.getQueryState(keyOf('a'))?.status, 'pending');
    await next.store.restore(next.client, 'srv', 'a');
    assert.equal(next.client.getQueryState(keyOf('a'))?.status, 'success');
});

test('a late restore does not replace a newer answer', async () => {
    const { backend } = memoryBackend();
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const slow: LyricsBackend = {
        ...backend,
        readMany: async () => {
            await gate;
            return [{ data: lyric('old'), invalidated: false, updatedAt: 1 }];
        },
    };
    const { client, store } = setUp(slow);
    const restoring = store.restore(client, 'srv', 'a');
    client.setQueryData(keyOf('a'), lyric('new'));
    release();
    await restoring;
    assert.equal(client.getQueryData<any>(keyOf('a')).text, 'new');
});

test('an answer marked out of date is still out of date after a restart', async () => {
    const { backend } = memoryBackend();
    const first = setUp(backend);
    first.client.setQueryData(keyOf('a'), lyric('a'));
    await first.client.invalidateQueries({ queryKey: keyOf('a') });
    await settle();
    const next = setUp(backend);
    await next.store.restore(next.client, 'srv', 'a');
    assert.equal(next.client.getQueryState(keyOf('a'))?.isInvalidated, true);
});

test('a list refresh marks the songs that are only on disk, and a refetch clears it', async () => {
    const { backend, puts } = memoryBackend();
    let clock = Date.now() + 1000;
    const first = setUp(backend, { now: () => clock });
    first.client.setQueryData(keyOf('a'), lyric('a'));
    await settle();
    await first.store.markStale();
    const next = setUp(backend, { now: () => clock });
    await next.store.restore(next.client, 'srv', 'a');
    const state = next.client.getQueryState<any>(keyOf('a'));
    assert.equal(state?.isInvalidated, true);
    assert.equal(state?.data.text, 'a', 'still shown while it is fetched again');
    // The same text comes back: the record must be saved as current all the same.
    clock += 1000;
    next.client.setQueryData(keyOf('a'), lyric('a'), { updatedAt: clock });
    await settle();
    assert.equal(puts.length, 2);
    const last = setUp(backend, { now: () => clock });
    await last.store.restore(last.client, 'srv', 'a');
    assert.equal(last.client.getQueryState(keyOf('a'))?.isInvalidated, false);
});

test('clear forgets one server, or all of them', async () => {
    const { backend, rows } = memoryBackend();
    const { client, store } = setUp(backend);
    client.setQueryData(keyOf('a', 'one'), lyric('a'));
    client.setQueryData(keyOf('a', 'two'), lyric('a'));
    await settle();
    await store.clear('one');
    assert.deepEqual([...rows.keys()], ['two/a']);
    await store.clear();
    assert.equal(rows.size, 0);
});

test('a song dropped from memory stays on disk', async () => {
    const { backend, rows } = memoryBackend();
    const { client } = setUp(backend);
    client.setQueryData(keyOf('a'), lyric('a'));
    client.removeQueries();
    await settle();
    assert.equal(rows.size, 1);
});

test('a failed write is reported and tried again at the next change', async () => {
    const { backend, puts } = memoryBackend();
    let broken = true;
    const flaky: LyricsBackend = {
        ...backend,
        putMany: async (entries) => {
            if (broken) throw new Error('quota');
            return backend.putMany(entries);
        },
    };
    const { client, errors } = setUp(flaky);
    client.setQueryData(keyOf('a'), lyric('a'));
    await settle();
    assert.equal(errors.length, 1);
    broken = false;
    await client.invalidateQueries({ queryKey: keyOf('a') });
    await settle();
    assert.deepEqual(puts, ['srv/a']);
});

test('a read that fails or hangs lets the page go on and is reported', async () => {
    const { backend } = memoryBackend();
    const failing = setUp({
        ...backend,
        readMany: async () => {
            throw new Error('no database');
        },
    });
    await failing.store.restore(failing.client, 'srv', 'a');
    assert.equal(failing.errors.length, 1);
    const hanging = setUp({ ...backend, readMany: () => new Promise(() => {}) }, { timeoutMs: 30 });
    await hanging.store.restore(hanging.client, 'srv', 'a');
    assert.equal(hanging.errors.length, 1);
    assert.equal(hanging.client.getQueryData(keyOf('a')), undefined);
});

const old = (songId: string, text: string, updatedAt: number, isInvalidated = false) => ({
    queryHash: JSON.stringify(keyOf(songId)),
    queryKey: keyOf(songId),
    state: { data: lyric(text), dataUpdatedAt: updatedAt, isInvalidated, status: 'success' },
});

test('lyrics from the old snapshot are adopted, and the newer of two answers wins', async () => {
    const { backend, puts, rows } = memoryBackend();
    const { store } = setUp(backend);
    assert.equal(await store.adopt([old('a', 'a', 5), old('b', 'b', 5, true)] as never), true);
    assert.equal(rows.get('srv/b')?.invalidated, true);
    assert.equal(rows.get('srv/a')?.updatedAt, 5);
    // A rollback to the old version and back: b was fetched again there, a was not.
    await store.adopt([old('a', 'older', 4), old('b', 'newer', 9)] as never);
    assert.equal((rows.get('srv/a')?.data as any).text, 'a');
    assert.equal((rows.get('srv/b')?.data as any).text, 'newer');
    assert.deepEqual(puts, ['srv/a', 'srv/b', 'srv/b']);
});

test('lyrics that could not be adopted are held for the snapshot until they are cleared', async () => {
    const { backend } = memoryBackend();
    const { errors, store } = setUp({
        ...backend,
        putMany: async () => {
            throw new Error('quota');
        },
    });
    assert.equal(await store.adopt([old('a', 'a', 5)] as never), false);
    assert.equal(errors.length, 1);
    assert.equal(store.held().length, 1);
    await store.clear('other');
    assert.equal(store.held().length, 1);
    await store.clear('srv');
    assert.equal(store.held().length, 0);
});

/** What `songLyrics`'s queryFn does with a saved choice: look first, then carry it into the answer. */
const fetchLyrics = (client: QueryClient, store: ReturnType<typeof createLyricsStore>, id = 'a') =>
    client.fetchQuery<any>({
        queryFn: async () => {
            await store.restore(client, 'srv', id);
            const prev = client.getQueryData<any>(keyOf(id));
            return lyric('fetched', {
                overrideSelection: prev?.overrideSelection ?? null,
                selectedOffsetMs: prev?.selectedOffsetMs ?? null,
            });
        },
        queryKey: keyOf(id),
    });
const mine = { overrideSelection: { id: 'mine' }, selectedOffsetMs: 250 };
const chosen = (rows: Map<string, LyricsRecord>, id = 'a') =>
    (rows.get(`srv/${id}`)?.data as any)?.overrideSelection?.id;

test('at the first launch a song waits for the old snapshot to be taken over', async () => {
    const { backend, rows } = memoryBackend();
    const { client, store } = setUp(backend, { settled: false });
    const fetching = fetchLyrics(client, store);
    await settle();
    await store.adopt([
        { ...old('a', 'a', 5), state: { ...old('a', 'a', 5).state, data: lyric('a', mine) } },
    ] as never);
    store.settled();
    assert.equal((await fetching).overrideSelection.id, 'mine');
    await settle();
    assert.equal(chosen(rows), 'mine');
});

test('a choice that could not be read is not overwritten by a fetched answer', async () => {
    const { backend, rows } = memoryBackend();
    const first = setUp(backend);
    first.client.setQueryData(keyOf('a'), lyric('a', mine));
    await settle();
    for (const readMany of [
        () => Promise.reject(new Error('no database')),
        () => new Promise<never>(() => {}),
    ]) {
        const next = setUp({ ...backend, readMany }, { timeoutMs: 20 });
        assert.equal((await fetchLyrics(next.client, next.store)).text, 'fetched');
        await settle();
        assert.equal(chosen(rows), 'mine');
        // A choice made now is the user's word, and is saved.
        next.client.setQueryData(
            keyOf('a'),
            lyric('fetched', { ...mine, overrideSelection: { id: 'other' } }),
        );
        await settle();
        assert.equal(chosen(rows), 'other');
        rows.get('srv/a')!.data = lyric('a', mine);
    }
});

test('a held song is read from what is held', async () => {
    const { backend, rows } = memoryBackend();
    let broken = true;
    const { client, store } = setUp({
        ...backend,
        putMany: async (entries) => {
            if (broken) throw new Error('quota');
            return backend.putMany(entries);
        },
    });
    const query = old('a', 'a', 5, true);
    await store.adopt([{ ...query, state: { ...query.state, data: lyric('a', mine) } }] as never);
    broken = false;
    assert.equal((await fetchLyrics(client, store)).overrideSelection.id, 'mine');
    await settle();
    assert.equal(chosen(rows), 'mine');
});

test('emptying the cache under a song on screen keeps its choice', async () => {
    const { backend, rows } = memoryBackend();
    const { client, store } = setUp(backend);
    client.setQueryData(keyOf('a'), lyric('a', mine));
    await settle();
    client.removeQueries();
    assert.equal((await fetchLyrics(client, store)).overrideSelection.id, 'mine');
    await settle();
    assert.equal(chosen(rows), 'mine');
});

test('back from a rollback, a choice beats a newer answer without one', async () => {
    const { backend, rows } = memoryBackend();
    const { client, store } = setUp(backend);
    client.setQueryData(keyOf('a'), lyric('a', mine), { updatedAt: 5 });
    await settle();
    await store.adopt([old('a', 'fetched by the old version', 9)] as never);
    assert.equal(chosen(rows), 'mine');
});

test('a read that is under way when the lyrics are cleared does not bring them back', async () => {
    const { backend } = memoryBackend();
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { client, store } = setUp({
        ...backend,
        readMany: async () => {
            await gate;
            return [{ data: lyric('a', mine), invalidated: false, updatedAt: 1 }];
        },
    });
    const restoring = store.restore(client, 'srv', 'a');
    await settle();
    await store.clear();
    release();
    await restoring;
    assert.equal(client.getQueryData(keyOf('a')), undefined);
});

test('a choice made or found while the lyrics were fetched is the one that is kept', () => {
    const picked = { id: 'mine' };
    const cached = {
        overrideData: 'my lyrics',
        overrideSelection: picked,
        selectedOffsetMs: 900,
        suppressRemoteAuto: true,
    };
    // Found meanwhile: the fetch knew of no pick, so the text comes from the cache too.
    assert.deepEqual(latestChoice(cached, null, null), cached);
    // The same pick was fetched: the new text, the new offset.
    assert.deepEqual(latestChoice(cached, picked, 'fetched again'), {
        ...cached,
        overrideData: 'fetched again',
    });
    assert.deepEqual(latestChoice(undefined, null, null), {
        overrideData: null,
        overrideSelection: null,
        selectedOffsetMs: null,
        suppressRemoteAuto: false,
    });
});

test('the app is wired to it', () => {
    const app = read('./app-lyrics-store.ts');
    assert.match(app, /^lyricsStore\.follow\(queryClient\);$/m);
    assert.match(
        read('../../../lib/app-query-persister.ts'),
        /createThrottledPersister\([^)]*'feishin',\s*Date\.now,\s*lyricsStore,\s*\)/,
    );
    const api = read('../api/lyrics-api.ts');
    const queryFn = api.slice(api.indexOf('songLyrics: ('));
    const look = queryFn.indexOf('await restoreSavedLyrics(args.serverId, song.id)');
    assert.ok(look > 0 && look < queryFn.indexOf('const prev ='), 'looked up before it is read');
    const latest = queryFn.indexOf('latestChoice(latest, asked, fetchedOverride)');
    assert.ok(latest > queryFn.lastIndexOf('await Promise.all'), 'read again after the fetch');
    const selector = read('../../sidebar/components/server-selector-items.tsx');
    assert.equal(selector.match(/removeQueries\(\)/g)?.length, 2, 'music folders: lyrics are kept');
    assert.match(selector, /\.clear\(\);\s*void clearSavedLyrics\(serverId\);/);
});

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const sources = (dir: URL): { path: string; text: string }[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const url = new URL(entry.name + (entry.isDirectory() ? '/' : ''), dir);
        if (entry.isDirectory()) return sources(url);
        if (!/\.tsx?$/.test(entry.name) || /\.harness\./.test(entry.name)) return [];
        return [{ path: url.pathname.split('/renderer/')[1], text: readFileSync(url, 'utf8') }];
    });

test('every place that empties or refreshes the whole cache says what happens to lyrics', () => {
    const all = sources(new URL('../../../', import.meta.url));
    const rule = (pattern: RegExp) =>
        all.filter(({ text }) => pattern.test(text)).map(({ path }) => path);
    const deletes = rule(/\w*[qQ]ueryClient\.(clear|removeQueries)\(\)/);
    assert.deepEqual(deletes.sort(), [
        'features/servers/components/edit-server-form.tsx',
        'features/settings/components/window/cache-settngs.tsx',
        'features/sidebar/components/server-selector-items.tsx',
    ]);
    for (const path of deletes) assert.match(read(`../../../${path}`), /clearSavedLyrics\(/, path);
    const refreshes = rule(/\w*[qQ]ueryClient\.invalidateQueries\(\)/);
    assert.deepEqual(refreshes.sort(), [
        'components/item-list/helpers/item-list-infinite-loader.ts',
        'components/item-list/helpers/item-list-paginated-loader.ts',
    ]);
    for (const path of refreshes) {
        assert.match(read(`../../../${path}`), /markSavedLyricsStale\(\)/, path);
    }
});

test('no reader may fetch before the saved lyrics were looked up', () => {
    const readers = sources(new URL('../../../', import.meta.url)).filter(({ text }) =>
        /lyricsQueries\.songLyrics\(/.test(text),
    );
    assert.equal(readers.length, 2);
    for (const { path, text } of readers) {
        assert.match(text, /const savedLookedUp = useSavedLyrics\(/, path);
        assert.match(text, /enabled:[^}]*savedLookedUp/, path);
    }
});
