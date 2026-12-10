import assert from 'node:assert/strict';
import test from 'node:test';

import {
    BATCH,
    CACHE_MAX,
    createPictureQueue,
    EXPIRY_MS,
    IN_FLIGHT,
    type PictureAnswer,
    type PictureCache,
    prunedCache,
} from './picture-queue.ts';

/**
 * The artist-photo queue (Task D9): batches of at most 20, two in flight, once per name per expiry,
 * partial answers asked again, an old hub stops it.
 *
 *     node --test src/renderer/features/photos/model/picture-queue.harness.ts
 */

const rig = (answer: (names: string[]) => PictureAnswer | Promise<PictureAnswer>) => {
    let cache: PictureCache = {};
    let clock = 1_000_000;
    const calls: string[][] = [];
    let flush: (() => void) | null = null;
    const delays: (number | undefined)[] = [];
    let dueAt = 0;
    let open = 0;
    let peak = 0;
    const queue = createPictureQueue({
        fetch: async (names) => {
            calls.push(names);
            open++;
            peak = Math.max(peak, open);
            try {
                return await answer(names);
            } finally {
                open--;
            }
        },
        getCache: () => cache,
        now: () => clock,
        schedule: (fn, delayMs) => {
            delays.push(delayMs);
            dueAt = clock + (delayMs ?? 0);
            flush = fn;
        },
        setEntries: (entries, at) => {
            for (const [k, url] of Object.entries(entries)) cache[k] = { at, url };
        },
    });
    const run = async () => {
        while (flush && dueAt <= clock) {
            const f = flush;
            flush = null;
            f();
            await new Promise((r) => setTimeout(r, 0));
        }
    };
    return {
        advance: (ms: number) => {
            clock += ms;
        },
        cache: () => cache,
        calls,
        delays,
        peak: () => peak,
        queue,
        reset: () => {
            cache = {};
        },
        run,
    };
};

const ok = (names: string[]): PictureAnswer => ({
    ok: true,
    partial: false,
    pictures: Object.fromEntries(names.map((n) => [n, `https://d/${n}`])),
});
const names = (n: number) => Array.from({ length: n }, (_, i) => `Artist ${i}`);

test('batchesOfTwentyTwoInFlight', async () => {
    const t = rig(ok);
    for (const n of names(45)) t.queue.want(n);
    await t.run();
    assert.deepEqual(
        t.calls.map((c) => c.length),
        [20, 20, 5],
    );
    assert.ok(t.peak() <= 2);
    assert.equal(IN_FLIGHT, 2);
    assert.equal(BATCH, 20);
});

test('onceEachPerExpiry', async () => {
    const t = rig(ok);
    t.queue.want('A');
    await t.run();
    t.queue.want('A');
    await t.run();
    assert.equal(t.calls.length, 1);
    t.advance(EXPIRY_MS + 1);
    t.queue.want('A');
    await t.run();
    assert.equal(t.calls.length, 2);
});

test('anEmptyAnswerIsRemembered', async () => {
    const t = rig((ns) => ({
        ok: true,
        partial: false,
        pictures: Object.fromEntries(ns.map((n) => [n, ''])),
    }));
    t.queue.want('Nobody');
    await t.run();
    t.queue.want('Nobody');
    await t.run();
    assert.equal(t.calls.length, 1);
    assert.equal(t.cache().Nobody.url, '');
});

test('partialAnswerAsksAgainForTheRest', async () => {
    let first = true;
    const t = rig((ns) => {
        if (first) {
            first = false;
            return { ok: true, partial: true, pictures: { [ns[0]]: 'https://d/0' } };
        }
        return ok(ns);
    });
    for (const n of ['A', 'B', 'C']) t.queue.want(n);
    await t.run();
    assert.deepEqual(t.calls[0], ['A', 'B', 'C']);
    assert.deepEqual(t.calls[1], ['B', 'C']);
    assert.equal(t.cache().C.url, 'https://d/C');
});

test('oldHubStopsTheAsking', async () => {
    const t = rig(() => ({ ok: false, status: 404 }));
    t.queue.want('A');
    await t.run();
    t.queue.want('B');
    await t.run();
    assert.equal(t.calls.length, 1);
    assert.equal(t.queue.isUnsupported(), true);
});

test('aNameThatLeftScreenIsNotAsked', async () => {
    const t = rig(ok);
    t.queue.want('A');
    t.queue.want('B');
    t.queue.unwant('A');
    await t.run();
    assert.deepEqual(t.calls[0], ['B']);
});

test('cacheIsPrunedByAgeAndSize', () => {
    const now = 10 * EXPIRY_MS;
    const cache: PictureCache = {
        old: { at: now - EXPIRY_MS - 1, url: 'x' },
        young: { at: now, url: 'y' },
    };
    assert.deepEqual(Object.keys(prunedCache(cache, now)), ['young']);
    const big: PictureCache = {};
    for (let i = 0; i < CACHE_MAX + 10; i++) big[`n${i}`] = { at: now - i, url: 'u' };
    const pruned = prunedCache(big, now);
    assert.equal(Object.keys(pruned).length, CACHE_MAX);
    assert.ok('n0' in pruned && !(`n${CACHE_MAX + 5}` in pruned));
});

test('aTransientFailureBacksOffAndAsksAgain', async () => {
    const t = rig(() => ({ ok: false, status: 503 }));
    t.queue.want('A');
    await t.run();
    assert.equal(t.calls.length, 1);
    assert.equal(t.queue.isUnsupported(), false);
    assert.equal(t.delays.at(-1), 30_000);
    // Not before the backoff has passed.
    t.queue.want('B');
    await t.run();
    assert.equal(t.calls.length, 1);
    t.advance(30_000);
    await t.run();
    assert.equal(t.calls.length, 2);
    assert.deepEqual(t.calls[1], ['A', 'B']);
    assert.equal(t.delays.at(-1), 60_000);
});

test('theBackoffDoublesToTenMinutesAndResetsOnSuccess', async () => {
    let fail = true;
    const t = rig((ns) => (fail ? { ok: false, status: 0 } : ok(ns)));
    t.queue.want('A');
    const seen: (number | undefined)[] = [];
    for (let i = 0; i < 7; i++) {
        await t.run();
        seen.push(t.delays.at(-1));
        t.advance(10 * 60_000);
    }
    assert.deepEqual(seen, [30_000, 60_000, 120_000, 240_000, 480_000, 600_000, 600_000]);
    fail = false;
    await t.run();
    assert.equal(t.cache().A.url, 'https://d/A');
    fail = true;
    t.queue.want('Z');
    await t.run();
    assert.equal(t.delays.at(-1), 30_000);
});

test('aNameWantedByTwoSurfacesStaysUntilBothLeave', async () => {
    const t = rig(ok);
    t.queue.want('A');
    t.queue.want('A');
    t.queue.unwant('A');
    await t.run();
    assert.deepEqual(t.calls[0], ['A']);
    const u = rig(ok);
    u.queue.want('B');
    u.queue.want('B');
    u.queue.unwant('B');
    u.queue.unwant('B');
    await u.run();
    assert.equal(u.calls.length, 0);
});
