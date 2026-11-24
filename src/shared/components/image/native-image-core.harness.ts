import assert from 'node:assert/strict';
import { resolveObjectURL } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import test from 'node:test';

type Cache = {
    forget: (keyOrUrl: string) => void;
    forgetItems: (ids: Iterable<string>) => void;
    holdCount: () => number;
    mustRevalidate: (key: string) => number;
    onForget: (listener: (ids: ReadonlySet<string>) => void) => () => void;
    peek: (key: string) => string | undefined;
};
type Core = {
    first: (request?: null | Request) => State;
    held: null | string;
    invalidated: (ids: ReadonlySet<string>) => boolean;
    onFetchError?: () => void;
    setState: (update: ((state: State) => State) | State) => void;
    unmount: () => void;
    update: (args: { enabled: boolean; request?: null | Request }) => (() => void) | void;
};
type Modules = {
    cache: {
        ImageMemoryCache: new (
            limits: { pinMs?: number },
            urls: { create: (blob: Blob) => string; revoke: (url: string) => void },
        ) => Cache;
    };
    core: { NativeImageCore: new (cache: Cache) => Core };
};
/**
 * Review L4 of `99477e450`:  node --test src/shared/components/image/native-image-core.harness.ts
 *
 * The risky part of the cover memory cache is the holds `useNativeImage` takes and gives back, and
 * the tests only matched source text. Its effect logic is `NativeImageCore` (the hook is the React
 * wrapper), driven here the way React drives it (first render, effect, the effect's cleanup before
 * the next one, unmount) against the real cache and `loadCachedImage`, a 127.0.0.1 stand-in that
 * answers when told, and object URLs that check, when one is revoked, that no element shows or
 * holds it. At the end every hold is back: the cache's hold count is 0.
 */
type Request = { cacheKey: string; url: string };
type State = { displaySrc?: string; status: string };

const load = async (): Promise<Modules | null> => {
    const core = await import('./native-image-core.ts').catch(() => null);
    const cache = await import('./image-memory-cache.ts').catch(() => null);
    return core && cache ? ({ cache, core } as unknown as Modules) : null;
};

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0, 0x43, 0, 1, 2, 3, 0xff, 0xd9]);
const tick = (ms = 10) => new Promise((resolve) => setTimeout(resolve, ms));

const standIn = async () => {
    const waiting: ServerResponse[] = [];
    const asked = new Map<string, number>();
    const server = createServer((req, res) => {
        const id = new URL(req.url!, 'http://x').searchParams.get('id')!;
        asked.set(id, (asked.get(id) ?? 0) + 1);
        waiting.push(res);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as { port: number };
    const base = `http://127.0.0.1:${port}`;
    return {
        /** Waits for `count` requests to arrive, answers them all, then lets the answers land. */
        answer: async (count = 1) => {
            for (let waited = 0; waiting.length < count && waited < 2000; waited += 5)
                await tick(5);
            assert.ok(
                waiting.length >= count,
                `${count} requests asked, ${waiting.length} arrived`,
            );
            for (const res of waiting.splice(0)) {
                res.setHeader('Cache-Control', 'public, no-cache');
                res.setHeader('Content-Type', 'image/jpeg');
                res.end(JPEG);
            }
            await tick(60);
        },
        asked: (id: string) => asked.get(id) ?? 0,
        close: () => {
            server.closeAllConnections();
            server.close();
        },
        request: (id: string, salt = 'a'): Request => ({
            cacheKey: ['subsonic', 'srv', '', id, 80].join(':'),
            url: `${base}/rest/getCoverArt.view?id=${id}&u=w&t=t${salt}&s=${salt}&size=80`,
        }),
    };
};

test('holds_return_to_zero_and_no_url_is_revoked_while_shown_or_held', async () => {
    const m = await load();
    assert.ok(m, 'no NativeImageCore: the hook cannot be driven outside React');
    const s = await standIn();
    const elements = new Set<{ core: Core; state: State }>();
    const violations: string[] = [];
    const cache = new m.cache.ImageMemoryCache(
        { pinMs: 40 },
        {
            create: (blob) => URL.createObjectURL(blob),
            revoke: (url) => {
                for (const element of elements) {
                    if (element.state.displaySrc === url || element.core.held === url) {
                        violations.push(url);
                    }
                }
                URL.revokeObjectURL(url);
            },
        },
    );
    // React's order: render (`first`), commit, the effect; the effect's cleanup before the next
    // run of it; on unmount the cleanup, then the unmount effect.
    const mount = (request: null | Request, enabled = true) => {
        const core = new m.core.NativeImageCore(cache);
        const element = {
            cleanup: undefined as (() => void) | undefined | void,
            core,
            effect: (next: null | Request = element.request, on = enabled) => {
                element.cleanup?.();
                element.request = next;
                element.cleanup = core.update({ enabled: on, request: next });
            },
            request,
            state: { status: 'idle' } as State,
            stopListening: () => {},
            unmount: () => {
                element.cleanup?.();
                core.unmount();
                element.stopListening();
                elements.delete(element);
            },
        };
        core.setState = (update) => {
            element.state = typeof update === 'function' ? update(element.state) : update;
        };
        element.state = core.first(request);
        elements.add(element);
        element.stopListening = cache.onForget((ids) => {
            if (core.invalidated(ids)) element.effect();
        });
        element.effect();
        return element;
    };
    const alive = (url?: string) => !!url && resolveObjectURL(url) !== undefined;
    // Balanced: the cache's holds are exactly the elements' (one each that holds a cover).
    const balanced = (step: string) => {
        const holding = [...elements].filter((element) => element.core.held).length;
        assert.equal(cache.holdCount(), holding, `${step}: holds ${cache.holdCount()}`);
    };

    try {
        // Mount: the cover loads.
        const a = mount(s.request('C1'));
        assert.equal(a.state.status, 'loading');
        await s.answer();
        assert.equal(a.state.status, 'loaded');
        const c1 = a.state.displaySrc!;
        assert.ok(alive(c1));
        balanced('mount');

        // Request change: C2 loads, C1 is let go (kept in memory).
        a.effect(s.request('C2'));
        await s.answer();
        const c2 = a.state.displaySrc!;
        assert.notEqual(c2, c1);
        assert.ok(alive(c1), 'C1 stays in memory');
        balanced('request change');

        // The same cover under a new salt: no request, the same URL.
        a.effect(s.request('C2', 'other-salt'));
        assert.equal(a.state.displaySrc, c2);
        assert.equal(s.asked('C2'), 1);
        balanced('same cover, new salt');

        // Abort: C3 in flight, then C4 asked before C3 answers.
        a.effect(s.request('C3'));
        await tick();
        a.effect(s.request('C4'));
        await tick();
        // Unmount mid-fetch.
        a.unmount();
        await s.answer(2);
        assert.ok(cache.peek(s.request('C3').cacheKey), 'C3 arrived after its row left: kept');
        assert.ok(cache.peek(s.request('C4').cacheKey), 'C4 arrived after unmount: kept');
        assert.equal(cache.holdCount(), 0, 'nothing is held after the unmount');

        // Remount on C1: on its first render, with no request, and held by the effect.
        const b = mount(s.request('C1'));
        assert.equal(b.state.displaySrc, c1, 'first render of the remount: the same image');
        assert.equal(s.asked('C1'), 1, 'the remount asked nothing');
        // Two elements on one cover.
        const c = mount(s.request('C1'));
        assert.equal(c.state.displaySrc, c1);
        b.unmount();
        assert.ok(alive(c1), 'still held by the other element');
        balanced('two elements, one unmounted');

        // A changed cover (M2): forgotten while shown; the element asks again and keeps the old
        // image on screen until the new one is there.
        cache.forgetItems(['C1']);
        assert.equal(c.state.status, 'loading', 'the element showing it asks again');
        await s.answer();
        assert.equal(s.asked('C1'), 2);
        assert.equal(c.state.status, 'loaded');
        assert.notEqual(c.state.displaySrc, c1, 'a new URL for the new bytes');
        assert.ok(!alive(c1), 'the old one is freed once nothing shows it');
        balanced('forgotten and asked again');

        // Disabled (off screen) and never loaded, then unmounted.
        const d = mount(s.request('C5'), false);
        assert.equal(d.state.status, 'idle');
        d.unmount();

        // A first render thrown away by React: rendered, never committed.
        new m.core.NativeImageCore(cache).first(s.request('C2'));

        c.unmount();
        await tick(80); // pins let go
        assert.equal(cache.holdCount(), 0, 'every hold is back');
        assert.deepEqual(violations, [], 'no URL was revoked while an element showed or held it');
    } finally {
        for (const element of [...elements]) element.unmount();
        s.close();
    }
});

test('the_hook_is_the_core_in_react', () => {
    const hook = readFileSync(new URL('./use-native-image.ts', import.meta.url), 'utf8');
    assert.match(hook, /new NativeImageCore\(/, 'useNativeImage runs NativeImageCore');
    assert.match(hook, /\.first\(request\)/, "the first render is the core's");
    assert.match(hook, /\.update\(/, "the effect is the core's");
    assert.match(hook, /\.unmount\(\)/);
    assert.match(hook, /onForget\(/, 'a changed cover reaches the element');
});

/**
 * Cover verify M1-M3 (owner report 2026-11-22): a failed cover is remembered, a failed tile keeps
 * its failure off screen, and a remount joins an empty-answer schedule. Driven on a fake clock
 * (`mock.timers`: setTimeout and Date) with `fetch` stubbed, so 30 min and 150 s schedules run in
 * milliseconds. Each test uses its own origin and ids (fetch-image's pools and schedules are per
 * module).
 */
type Answer =
    | 'empty'
    | 'html200'
    | 'image2'
    | 'image'
    | 'missingParam'
    | 'network'
    | 'notFoundXml'
    | 'refusedJson'
    | 'refusedXml'
    | 's401'
    | 's403'
    | 's404'
    | 's501'
    | 's503';

const subsonicXml = (code: number, message: string) =>
    new Response(
        `<subsonic-response xmlns="http://subsonic.org/restapi" status="failed" version="1.16.1">` +
            `<error code="${code}" message="${message}"></error></subsonic-response>`,
        { headers: { 'Content-Type': 'application/xml' }, status: 200 },
    );
type Ask = { at: number; cache?: RequestCache; id: string };
const JPEG2 = Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0, 0x43, 0, 9, 9, 9, 0xff, 0xd9]);

/** `answers` gives the answer, or the answer and how long it takes (on the fake clock). */
const fakeNet = (
    t: import('node:test').TestContext,
    answers: (id: string, n: number) => [Answer, number] | Answer,
) => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
    const real = globalThis.fetch;
    const asks: Ask[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const id = new URL(String(input)).searchParams.get('id')!;
        asks.push({ at: Date.now(), cache: init?.cache, id });
        const given = answers(id, asks.filter((ask) => ask.id === id).length);
        const [answer, ms] = Array.isArray(given) ? given : [given, 0];
        if (ms > 0) await new Promise((resolve) => setTimeout(resolve, ms));
        switch (answer) {
            case 'empty':
                return new Response(null, { status: 200 });
            case 'html200':
                return new Response('<html>no</html>', {
                    headers: { 'Content-Type': 'text/html' },
                    status: 200,
                });
            case 'image':
                return new Response(JPEG, { headers: { 'Content-Type': 'image/jpeg' } });
            case 'image2':
                return new Response(JPEG2, { headers: { 'Content-Type': 'image/jpeg' } });
            case 'missingParam':
                return subsonicXml(10, "missing parameter: 'u'");
            case 'network':
                throw new TypeError('fetch failed');
            case 'notFoundXml':
                return subsonicXml(70, 'Artwork not found');
            case 'refusedJson':
                return new Response(
                    JSON.stringify({
                        'subsonic-response': {
                            error: { code: 40, message: 'Wrong username or password' },
                            status: 'failed',
                            version: '1.16.1',
                        },
                    }),
                    { headers: { 'Content-Type': 'application/json' }, status: 200 },
                );
            case 'refusedXml':
                return subsonicXml(40, 'Wrong username or password');
            case 's401':
                return new Response(null, { status: 401 });
            case 's403':
                return new Response(null, { status: 403 });
            case 's404':
                return new Response('<html>Not Found</html>', {
                    headers: { 'Content-Type': 'text/html' },
                    status: 404,
                });
            case 's501':
                return new Response(null, { status: 501 });
            case 's503':
                return new Response(null, { status: 503 });
        }
    }) as typeof fetch;
    t.after(() => {
        globalThis.fetch = real;
    });
    const flush = async () => {
        for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setImmediate(resolve));
    };
    /** Moves the fake clock on in steps, letting each step's promises settle. */
    const advance = async (ms: number, step = 100) => {
        for (let done = 0; done < ms; done += step) {
            t.mock.timers.tick(Math.min(step, ms - done));
            await flush();
        }
    };
    return {
        advance,
        asked: (id: string) => asks.filter((ask) => ask.id === id),
        flush,
    };
};

/** One element, driven the way React drives it; `states` is every state it was given. */
const element = (m: Modules, cache: Cache, request: Request, enabled = true) => {
    const core = new m.core.NativeImageCore(cache);
    const states: string[] = [];
    let state: State = { status: 'idle' };
    core.setState = (update) => {
        state = typeof update === 'function' ? update(state) : update;
        states.push(state.status);
    };
    state = core.first(request);
    states.push(state.status);
    let current = request;
    let on = enabled;
    let cleanup = core.update({ enabled, request });
    const effect = () => {
        cleanup?.();
        cleanup = core.update({ enabled: on, request: current });
    };
    // As useNativeImage: a forgotten cover (B-428) re-runs the effect.
    const stopListening = cache.onForget((ids) => {
        if (core.invalidated(ids)) effect();
    });
    return {
        effect: (next: boolean, nextRequest: Request = current) => {
            on = next;
            current = nextRequest;
            effect();
        },
        get state() {
            return state;
        },
        states,
        unmount: () => {
            cleanup?.();
            core.unmount();
            stopListening();
        },
    };
};

const coverOf = (origin: string, id: string): Request => ({
    cacheKey: ['subsonic', 'srv', '', id, 80].join(':'),
    url: `${origin}/rest/getCoverArt.view?id=${id}&size=80`,
});

const MIN = 60_000;

/** Mounts, lets the answer land, unmounts; returns the element's states. */
const mountOnce = async (
    m: Modules,
    cache: Cache,
    request: Request,
    net: ReturnType<typeof fakeNet>,
) => {
    const e = element(m, cache, request);
    await net.flush();
    await net.advance(10_000, 500); // a short schedule (503) ends within 7 s
    const states = [...e.states];
    e.unmount();
    return states;
};

for (const [mode, id] of [
    ['s404', 'nf'],
    ['html200', 'doc'],
] as const) {
    test(`a_${mode}_cover_is_asked_once_across_remounts_for_30_min_then_again`, async (t) => {
        const m = (await load())!;
        const net = fakeNet(t, () => mode);
        const cache = new m.cache.ImageMemoryCache(
            {},
            {
                create: (blob) => URL.createObjectURL(blob),
                revoke: (url) => URL.revokeObjectURL(url),
            },
        );
        const request = coverOf(`http://m1-${mode}.test`, id);
        const first = await mountOnce(m, cache, request, net);
        assert.equal(first.at(-1), 'error');
        assert.equal(net.asked(id).length, 1);
        for (let i = 0; i < 5; i += 1) {
            const states = await mountOnce(m, cache, request, net);
            assert.deepEqual(
                [...new Set(states)],
                ['error'],
                `remount ${i}: ${states.join(' > ')} (the tint shows before the icon)`,
            );
        }
        assert.equal(net.asked(id).length, 1, 'a remembered failure was asked again');
        await net.advance(30 * MIN, 60_000);
        await mountOnce(m, cache, request, net);
        assert.equal(net.asked(id).length, 2, 'past 30 min the cover is asked again');
    });
}

for (const [mode, id] of [
    ['s503', 'busy'],
    ['network', 'offline'],
] as const) {
    test(`a_${mode}_cover_is_asked_on_every_remount_as_before`, async (t) => {
        const m = (await load())!;
        const net = fakeNet(t, () => mode);
        const cache = new m.cache.ImageMemoryCache(
            {},
            {
                create: (blob) => URL.createObjectURL(blob),
                revoke: (url) => URL.revokeObjectURL(url),
            },
        );
        const request = coverOf(`http://m1-${mode}.test`, id);
        const askedBefore: number[] = [];
        for (let i = 0; i < 5; i += 1) {
            askedBefore.push(net.asked(id).length);
            const states = await mountOnce(m, cache, request, net);
            assert.equal(states.at(-1), 'error');
            assert.ok(
                net.asked(id).length > askedBefore[i],
                `remount ${i}: a transient failure was remembered`,
            );
        }
    });
}

test('an_exhausted_empty_schedule_is_remembered_5_min', async (t) => {
    const m = (await load())!;
    const net = fakeNet(t, () => 'empty');
    const cache = new m.cache.ImageMemoryCache(
        {},
        {
            create: (blob) => URL.createObjectURL(blob),
            revoke: (url) => URL.revokeObjectURL(url),
        },
    );
    const request = coverOf('http://m1-exhausted.test', 'void');
    const e = element(m, cache, request);
    await net.advance(160_000, 500);
    assert.equal(e.state.status, 'error', 'the schedule ran out');
    e.unmount();
    const spent = net.asked('void').length;
    assert.equal(spent, 9, 'the whole schedule');
    for (let i = 0; i < 5; i += 1) {
        const states = await mountOnce(m, cache, request, net);
        assert.deepEqual([...new Set(states)], ['error'], `remount ${i}: ${states.join(' > ')}`);
    }
    assert.equal(
        net.asked('void').length,
        spent,
        'an exhausted cover was asked again within 5 min',
    );
    await net.advance(5 * MIN, 60_000);
    const e2 = element(m, cache, request);
    await net.flush();
    assert.equal(net.asked('void').length, spent + 1, 'past 5 min the cover is asked again');
    e2.unmount();
});

test('a_cover_changed_in_the_app_after_it_failed_is_asked_at_once', async (t) => {
    const m = (await load())!;
    let mode: Answer = 's404';
    const net = fakeNet(t, () => mode);
    const cache = new m.cache.ImageMemoryCache(
        {},
        {
            create: (blob) => URL.createObjectURL(blob),
            revoke: (url) => URL.revokeObjectURL(url),
        },
    );
    const request = coverOf('http://m1-forget.test', 'changed');
    await mountOnce(m, cache, request, net);
    assert.equal(net.asked('changed').length, 1);
    mode = 'image';
    cache.forgetItems(['changed']);
    const e = element(m, cache, request);
    await net.flush();
    assert.equal(net.asked('changed').length, 2, 'forgetItems left the failure remembered');
    assert.equal(e.state.status, 'loaded');
    e.unmount();
});

test('a_remembered_failure_skips_the_lists_debounce', () => {
    // A debounced element (the table rows) renders its first frame with no request, so `first`
    // cannot see the failure and the tint shows for the debounce: a remembered key is not debounced,
    // like a cover the session has loaded.
    const image = readFileSync(new URL('./image.tsx', import.meta.url), 'utf8');
    assert.match(image, /failures\.failed\(/, 'image.tsx does not read the failure memory');
});

test('a_404_that_lands_after_its_tile_left_is_remembered', async (t) => {
    // The Fresh shelf's missing thumbnail answers 404 after ~1.6 s of redirects; a tile scrolled
    // away before that aborted its wait, and its next visit asked again.
    const m = (await load())!;
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
    const real = globalThis.fetch;
    let asked = 0;
    globalThis.fetch = (async () => {
        asked += 1;
        await new Promise((resolve) => setTimeout(resolve, 1600));
        return new Response('<html>Not Found</html>', {
            headers: { 'Content-Type': 'text/html' },
            status: 404,
        });
    }) as typeof fetch;
    t.after(() => {
        globalThis.fetch = real;
    });
    const flush = async () => {
        for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setImmediate(resolve));
    };
    const cache = new m.cache.ImageMemoryCache(
        {},
        {
            create: (blob) => URL.createObjectURL(blob),
            revoke: (url) => URL.revokeObjectURL(url),
        },
    );
    const request = coverOf('http://m1-late.test', 'late');
    const e = element(m, cache, request);
    await flush();
    t.mock.timers.tick(500);
    await flush();
    e.unmount(); // scrolled away mid-chain
    t.mock.timers.tick(1500);
    await flush();
    const again = element(m, cache, request);
    await flush();
    assert.equal(asked, 1, 'the 404 that landed late was not remembered');
    assert.deepEqual([...new Set(again.states)], ['error']);
    again.unmount();
});

test('a_failed_tile_keeps_its_failure_off_screen', async (t) => {
    // M2: the Fresh tile stays mounted and is disabled when it leaves the viewport; its `error` went
    // back to `idle` (the tint) there, and the tile asked again when it came back.
    const m = (await load())!;
    const net = fakeNet(t, (id) => (id === 'busy-tile' ? 's503' : 's404'));
    const cache = new m.cache.ImageMemoryCache(
        {},
        {
            create: (blob) => URL.createObjectURL(blob),
            revoke: (url) => URL.revokeObjectURL(url),
        },
    );
    const e = element(m, cache, coverOf('http://m2.test', 'tile'));
    await net.flush();
    assert.equal(e.state.status, 'error');
    const from = e.states.length;
    for (let i = 0; i < 5; i += 1) {
        e.effect(false); // scrolled away
        await net.advance(60_000, 10_000);
        e.effect(true); // back
        await net.flush();
    }
    const between = e.states.slice(from);
    assert.deepEqual(
        [...new Set(between)],
        ['error'],
        `off screen and back: ${between.join(' > ')} (the tint)`,
    );
    assert.equal(net.asked('tile').length, 1, 'asked again within 30 min');
    e.unmount();

    // A remount off screen of a remembered cover: the icon, not the tint.
    const off = element(m, cache, coverOf('http://m2.test', 'tile'), false);
    assert.deepEqual([...new Set(off.states)], ['error'], off.states.join(' > '));
    off.unmount();

    // A transient failure is not remembered: it keeps `error` off screen, and asks again when back.
    const busy = element(m, cache, coverOf('http://m2.test', 'busy-tile'));
    await net.advance(10_000, 500);
    assert.equal(busy.state.status, 'error');
    const asked = net.asked('busy-tile').length;
    const at = busy.states.length;
    busy.effect(false);
    assert.deepEqual(busy.states.slice(at), ['error'], 'off screen: still the icon');
    busy.effect(true);
    await net.flush();
    assert.ok(net.asked('busy-tile').length > asked, 'a transient failure is asked again');
    busy.unmount();
});

const delaysOf = async () =>
    ((await import('./fetch-image.ts')) as unknown as { RETRY_DELAYS_MS: number[] })
        .RETRY_DELAYS_MS;

/** The asks' gaps against the schedule: the i-th re-ask comes at least `delays[i]` after the one before. */
const tooSoon = (asks: Ask[], delays: number[]) =>
    asks
        .slice(1)
        .map((ask, i) => ({ gap: ask.at - asks[i].at, i, min: delays[i] }))
        .filter(({ gap, min }) => gap < min);

test('a_remount_joins_an_empty_answer_schedule_instead_of_restarting_it', async (t) => {
    // M3: B-415's empty cover gets the whole schedule (9 asks in about 2 min); the row's abort
    // ended it and the next mount started again from the first ask, so a row scrolled past every
    // second asked every second.
    const m = (await load())!;
    const delays = await delaysOf();
    const net = fakeNet(t, () => 'empty');
    const cache = new m.cache.ImageMemoryCache(
        {},
        {
            create: (blob) => URL.createObjectURL(blob),
            revoke: (url) => URL.revokeObjectURL(url),
        },
    );
    const request = coverOf('http://m3.test', 'hollow');
    for (let second = 0; second < 150; second += 1) {
        const e = element(m, cache, request);
        await net.advance(900);
        e.unmount();
        await net.advance(100);
    }
    const asks = net.asked('hollow');
    assert.ok(asks.length <= delays.length + 1, `${asks.length} asks in 150 s`);
    assert.deepEqual(tooSoon(asks, delays), [], 'asked twice within one delay step');
});

test('two_rows_of_one_empty_cover_share_its_schedule', async (t) => {
    // The side queue holds a song twice: both rows mount together and each ran its own schedule.
    const m = (await load())!;
    const delays = await delaysOf();
    const net = fakeNet(t, () => 'empty');
    const cache = new m.cache.ImageMemoryCache(
        {},
        {
            create: (blob) => URL.createObjectURL(blob),
            revoke: (url) => URL.revokeObjectURL(url),
        },
    );
    const a = element(m, cache, coverOf('http://m3-twice.test', 'twice'));
    const b = element(m, cache, coverOf('http://m3-twice.test', 'twice'));
    await net.advance(4_000);
    a.unmount(); // one row leaves; the other keeps the schedule going
    await net.advance(156_000, 500);
    const asks = net.asked('twice');
    assert.ok(asks.length <= delays.length + 1, `${asks.length} asks for one cover`);
    assert.deepEqual(tooSoon(asks, delays), [], 'asked twice within one delay step');
    assert.equal(b.state.status, 'error', 'the row that stayed ends as the icon');
    b.unmount();
});

/** Fix round 1: a fresh cache with real object URLs. */
const newCache = (m: Modules) =>
    new m.cache.ImageMemoryCache(
        {},
        {
            create: (blob) => URL.createObjectURL(blob),
            revoke: (url) => URL.revokeObjectURL(url),
        },
    );

/** The bytes of the cover kept for `key`, if any. */
const keptBytes = async (cache: Cache, key: string) => {
    const url = cache.peek(key);
    const blob = url ? resolveObjectURL(url) : undefined;
    return blob ? Buffer.from(await blob.arrayBuffer()) : undefined;
};

test('review_1a_a_forget_during_a_first_ask_asks_again_revalidating', async (t) => {
    // B-428: a cover changed while its first ask is in flight. The re-run joined that ask (no
    // `no-cache` request), kept the old bytes and marked the revalidation done.
    const m = (await load())!;
    const net = fakeNet(t, (_id, n) => (n === 1 ? ['image', 2000] : ['image2', 5000]));
    const cache = newCache(m);
    const request = coverOf('http://r1a.test', 'changed-a');
    const e = element(m, cache, request);
    await net.advance(1000);
    cache.forgetItems(['changed-a']);
    await net.flush();
    const asks = net.asked('changed-a');
    assert.equal(asks.length, 2, 'the re-run joined the fetch sent before the change');
    assert.equal(asks[1].cache, 'no-cache', 'the ask after the change does not revalidate');
    await net.advance(1500); // the old answer lands
    assert.equal(await keptBytes(cache, request.cacheKey), undefined, 'the old bytes were kept');
    assert.ok(cache.mustRevalidate(request.cacheKey) > 0, 'the old answer marked it revalidated');
    await net.advance(5000); // the new one
    assert.equal(e.state.status, 'loaded');
    assert.deepEqual(await keptBytes(cache, request.cacheKey), JPEG2);
    assert.equal(cache.mustRevalidate(request.cacheKey), 0);
    e.unmount();
});

test('review_1b_a_forget_after_the_last_ask_left_asks_at_once', async (t) => {
    // The row left while its 9th (last) ask was in flight; the cover then changed.
    const m = (await load())!;
    let changed = false;
    const net = fakeNet(t, (_id, n) => (changed ? 'image' : n === 9 ? ['empty', 10_000] : 'empty'));
    const cache = newCache(m);
    const request = coverOf('http://r1b.test', 'changed-b');
    const e = element(m, cache, request);
    await net.advance(122_000, 500);
    assert.equal(net.asked('changed-b').length, 9);
    e.unmount();
    changed = true;
    cache.forgetItems(['changed-b']);
    const again = element(m, cache, request);
    await net.flush();
    assert.equal(net.asked('changed-b').length, 10, 'the changed cover was not asked');
    assert.equal(again.state.status, 'loaded', again.states.join(' > '));
    again.unmount();
});

test('review_1c_a_forget_mid_schedule_asks_at_once', async (t) => {
    // The row left after its 7th ask; the cover then changed: it waited up to 30 s (the tint).
    const m = (await load())!;
    let changed = false;
    const net = fakeNet(t, () => (changed ? 'image' : 'empty'));
    const cache = newCache(m);
    const request = coverOf('http://r1c.test', 'changed-c');
    const e = element(m, cache, request);
    await net.advance(62_000, 500);
    assert.equal(net.asked('changed-c').length, 7);
    e.unmount();
    changed = true;
    cache.forgetItems(['changed-c']);
    const again = element(m, cache, request);
    await net.flush();
    assert.equal(net.asked('changed-c').length, 8, 'the changed cover waited for the schedule');
    assert.equal(again.state.status, 'loaded', again.states.join(' > '));
    again.unmount();
});

test('review_2_a_late_empty_answer_starts_the_schedules_count', async (t) => {
    // The empty answer takes longer (1.5 s) than the row stays (900 ms): the abort lost it, no
    // progress was written, and every remount sent a fresh first ask (probe A: 60 asks in 60 s).
    const m = (await load())!;
    const delays = await delaysOf();
    const net = fakeNet(t, () => ['empty', 1500]);
    const cache = newCache(m);
    const request = coverOf('http://r2.test', 'slow-empty');
    for (let second = 0; second < 150; second += 1) {
        const e = element(m, cache, request);
        await net.advance(900);
        e.unmount();
        await net.advance(100);
    }
    const asks = net.asked('slow-empty');
    // The bound: the schedule's 9 asks, plus one more first ask sent by the remount at 1 s, before
    // the first (empty) answer landed at 1.5 s and started the count.
    // Measured: 10 asks, at +0.1, 1.1, 2.1, 4.1, 8.1, 16.1, 32.1, 62.1, 92.1 and 122.1 s.
    assert.equal(asks.length, delays.length + 2, `${asks.length} asks in 150 s`);
    const schedule = [asks[0], ...asks.slice(2)];
    assert.ok(asks[1].at - asks[0].at >= delays[0], 'the second first ask came sooner than 1 s');
    assert.deepEqual(tooSoon(schedule, delays), [], 'asked twice within one delay step');
});

test('review_3a_a_remount_during_the_last_ask_waits_for_its_answer', async (t) => {
    // The 9th (last) ask is in flight when the row leaves and comes back. The remount ended at
    // once as `exhausted` (5 min of icon), though that answer was the image.
    const m = (await load())!;
    const net = fakeNet(t, (_id, n) => (n === 9 ? ['image', 5000] : 'empty'));
    const cache = newCache(m);
    const request = coverOf('http://r3a.test', 'last-ask');
    const e = element(m, cache, request);
    await net.advance(122_000, 500);
    assert.equal(net.asked('last-ask').length, 9);
    e.unmount();
    await net.advance(500); // gone for a moment: the schedule stops (a same-tick remount joins it)
    const again = element(m, cache, request);
    await net.advance(30_000, 500);
    assert.equal(net.asked('last-ask').length, 9, 'a 10th ask');
    assert.equal(again.state.status, 'loaded', again.states.join(' > '));
    again.unmount();
});

test('review_3a_a_spent_schedule_never_asks_a_10th_time', async (t) => {
    const m = (await load())!;
    const net = fakeNet(t, (_id, n) => (n === 9 ? ['empty', 5000] : 'empty'));
    const cache = newCache(m);
    const request = coverOf('http://r3a2.test', 'spent');
    const e = element(m, cache, request);
    await net.advance(122_000, 500);
    e.unmount();
    await net.advance(500); // gone for a moment: the schedule stops (a same-tick remount joins it)
    const again = element(m, cache, request);
    await net.advance(30_000, 500);
    assert.equal(net.asked('spent').length, 9, 'a 10th ask');
    assert.equal(again.state.status, 'error');
    again.unmount();
});

test('review_3b_a_late_cover_evicted_later_is_asked_again', async (t) => {
    // The 9th ask's late image was kept; the entry then went (LRU or `forget`). The next mount
    // resumed the spent schedule and remembered a cover that exists as `exhausted` for 5 min.
    const m = (await load())!;
    const net = fakeNet(t, (_id, n) => (n === 9 ? ['image', 5000] : 'empty'));
    const cache = newCache(m);
    const request = coverOf('http://r3b.test', 'evicted');
    const e = element(m, cache, request);
    await net.advance(122_000, 500);
    e.unmount();
    await net.advance(6000, 500); // the late image lands and is kept
    assert.ok(cache.peek(request.cacheKey), 'the late image was kept');
    cache.forget(request.cacheKey);
    const again = element(m, cache, request);
    await net.flush();
    assert.equal(net.asked('evicted').length, 10, 'an evicted cover was not asked again');
    again.unmount();
});

test('review_4_a_501_is_remembered_like_a_404', async (t) => {
    // fetchImage fails 501/505 at once (DEFINITIVE_5XX): final there, so final here too.
    const m = (await load())!;
    const net = fakeNet(t, () => 's501');
    const cache = newCache(m);
    const request = coverOf('http://r4.test', 'not-implemented');
    for (let i = 0; i < 5; i += 1) await mountOnce(m, cache, request, net);
    assert.equal(net.asked('not-implemented').length, 1, 'a 501 was asked on every mount');
    await net.advance(30 * MIN, 60_000);
    await mountOnce(m, cache, request, net);
    assert.equal(net.asked('not-implemented').length, 2, 'past 30 min it is asked again');
});

// B-550: a refused sign-in says nothing about the cover. Navidrome answers it 200 with a Subsonic
// error, and the failure key holds no credentials, so remembering it kept every cover seen during
// the refusal blank for 30 min after the login was fixed.
for (const [mode, id] of [
    ['refusedXml', 'xml'],
    ['refusedJson', 'json'],
    ['missingParam', 'param'],
    ['s401', 'u401'],
    ['s403', 'u403'],
] as const) {
    test(`b550_${mode}_is_not_remembered_and_the_cover_returns_after_sign_in`, async (t) => {
        const m = (await load())!;
        let signedIn = false;
        const net = fakeNet(t, () => (signedIn ? 'image' : mode));
        const cache = newCache(m);
        const request = coverOf(`http://b550-${id}.test`, id);
        const first = await mountOnce(m, cache, request, net);
        assert.equal(first.at(-1), 'error');
        assert.equal(net.asked(id).length, 1, 'a refusal is final for this mount: no re-asks');
        signedIn = true;
        const after = await mountOnce(m, cache, request, net);
        assert.equal(net.asked(id).length, 2, 'the cover was not asked again after the sign-in');
        assert.equal(after.at(-1), 'loaded');
    });
}

test('b550_a_refusal_that_lands_after_its_tile_left_is_not_remembered', async (t) => {
    const m = (await load())!;
    const net = fakeNet(t, (_id, n) => (n === 1 ? ['refusedXml', 1600] : 'image'));
    const cache = newCache(m);
    const request = coverOf('http://b550-late.test', 'late-refusal');
    const e = element(m, cache, request);
    await net.flush();
    await net.advance(500);
    e.unmount(); // scrolled away while the refusal was on its way
    await net.advance(1500);
    const after = await mountOnce(m, cache, request, net);
    assert.equal(net.asked('late-refusal').length, 2, 'a late refusal was remembered');
    assert.equal(after.at(-1), 'loaded');
});

test('b550_subsonics_data_not_found_is_still_remembered', async (t) => {
    // Code 70 is the one Subsonic failure about the cover itself.
    const m = (await load())!;
    const net = fakeNet(t, () => 'notFoundXml');
    const cache = newCache(m);
    const request = coverOf('http://b550-nf.test', 'gone');
    for (let i = 0; i < 4; i += 1) await mountOnce(m, cache, request, net);
    assert.equal(net.asked('gone').length, 1, 'a cover the server says is gone was asked again');
});

test('review_5_a_recycled_tile_off_screen_does_not_carry_the_old_covers_icon', async (t) => {
    const m = (await load())!;
    const net = fakeNet(t, (id) => (id === 'tile-a' ? 's404' : 'image'));
    const cache = newCache(m);
    const e = element(m, cache, coverOf('http://r5.test', 'tile-a'));
    await net.flush();
    assert.equal(e.state.status, 'error');
    e.effect(false, coverOf('http://r5.test', 'tile-b')); // recycled while off screen
    assert.equal(e.state.status, 'idle', "the new cover shows the old one's icon");
    e.unmount();
});

test('review_5_the_debounce_skip_is_in_the_effective_request', () => {
    const image = readFileSync(new URL('./image.tsx', import.meta.url), 'utf8');
    assert.match(
        image,
        /effectiveImageRequest =\s*isInSessionCache \|\| failedLately \|\| !enableDebounce/,
        'a remembered failure is not exempt from the debounce',
    );
});

test('rereview_1_a_late_image_wakes_a_remount_waiting_mid_schedule', async (t) => {
    // Probe F: the row left during its 7th ask, which answered the image 5 s later; the remount
    // waited on the tint (image in memory) until the 8th ask, 30 s after the 7th.
    const m = (await load())!;
    const net = fakeNet(t, (_id, n) => (n === 7 ? ['image', 5000] : 'empty'));
    const cache = newCache(m);
    const request = coverOf('http://rr1.test', 'mid-late');
    const e = element(m, cache, request);
    await net.advance(62_000, 500);
    assert.equal(net.asked('mid-late').length, 7);
    const sent7 = net.asked('mid-late')[6].at;
    e.unmount();
    await net.advance(1000);
    const again = element(m, cache, request);
    await net.advance(sent7 + 5000 - Date.now() + 100); // 100 ms past the landing
    assert.equal(
        again.state.status,
        'loaded',
        `${again.states.join(' > ')} 100 ms after the image landed`,
    );
    await net.advance(40_000, 1000);
    assert.equal(net.asked('mid-late').length, 7, 'an extra ask with the image in memory');
    again.unmount();
});

for (const late of ['s503', 'network'] as const) {
    test(`rereview_2_a_late_${late}_last_answer_is_not_remembered_as_exhausted`, async (t) => {
        // Probe G: the 9th answer is transient and lands after the row left; the spent resume
        // remembered it as `exhausted` for 5 min (inline, it is not remembered at all).
        const m = (await load())!;
        const net = fakeNet(t, (_id, n) => (n === 9 ? [late, 3000] : 'empty'));
        const cache = newCache(m);
        const request = coverOf(`http://rr2-${late}.test`, `last-${late}`);
        const e = element(m, cache, request);
        await net.advance(122_000, 500);
        assert.equal(net.asked(`last-${late}`).length, 9);
        e.unmount();
        await net.advance(500);
        const again = element(m, cache, request);
        await net.advance(25_000, 500);
        assert.equal(again.state.status, 'error');
        again.unmount();
        const third = element(m, cache, request);
        await net.flush();
        assert.equal(net.asked(`last-${late}`).length, 10, 'a transient answer was remembered');
        third.unmount();
    });
}

test('rereview_3_a_stale_landed_does_not_skip_the_wait_for_the_last_ask', async (t) => {
    // Guard: `onSend` clears `landed`. The row leaves during the 8th ask (a late empty answer)
    // and again during the 9th (the image): the stale "empty" ended the remount as `exhausted`.
    const m = (await load())!;
    const net = fakeNet(t, (_id, n) =>
        n === 8 ? ['empty', 5000] : n === 9 ? ['image', 3000] : 'empty',
    );
    const cache = newCache(m);
    const request = coverOf('http://rr3a.test', 'stale-landed');
    const first = element(m, cache, request);
    await net.advance(92_000, 500); // the 8th ask went at ~91.5 s
    assert.equal(net.asked('stale-landed').length, 8);
    first.unmount();
    await net.advance(6000, 500); // the 8th's empty answer lands while the row is gone
    const second = element(m, cache, request);
    while (net.asked('stale-landed').length < 9) await net.advance(100); // the 9th ask goes
    second.unmount(); // and its row leaves at once; the image lands 3 s after the send
    await net.advance(500);
    const third = element(m, cache, request); // resumes the spent schedule, the 9th in flight
    assert.ok(!cache.peek(request.cacheKey), 'the image landed before the remount');
    await net.advance(4000, 500);
    assert.equal(third.state.status, 'loaded', third.states.join(' > '));
    assert.equal(net.asked('stale-landed').length, 9);
    third.unmount();
});

test('rereview_3_the_spent_wait_ends_when_the_last_answer_lands', async (t) => {
    // Guard: `wake` on the spent wait. Without it the tile waits out the re-ask timeout (~19 s).
    const m = (await load())!;
    const net = fakeNet(t, (_id, n) => (n === 9 ? ['image', 5000] : 'empty'));
    const cache = newCache(m);
    const request = coverOf('http://rr3b.test', 'spent-wake');
    const e = element(m, cache, request);
    await net.advance(122_000, 500);
    const sent9 = net.asked('spent-wake')[8].at;
    e.unmount();
    await net.advance(500);
    const again = element(m, cache, request);
    await net.advance(sent9 + 5000 - Date.now() + 100);
    assert.equal(
        again.state.status,
        'loaded',
        `${again.states.join(' > ')} 100 ms after the landing`,
    );
    again.unmount();
});

test('rereview_4_an_unrelated_forget_does_not_restart_another_covers_schedule', async (t) => {
    // Probe A with a forget of another item every second: the global count stopped every run
    // from writing progress (60 asks in 60 s).
    const m = (await load())!;
    const delays = await delaysOf();
    const net = fakeNet(t, () => ['empty', 1500]);
    const cache = newCache(m);
    const request = coverOf('http://rr4.test', 'slow-empty-2');
    for (let second = 0; second < 150; second += 1) {
        const e = element(m, cache, request);
        await net.advance(900);
        e.unmount();
        cache.forgetItems([`unrelated-${second}`]);
        await net.advance(100);
    }
    const asks = net.asked('slow-empty-2');
    assert.equal(asks.length, delays.length + 2, `${asks.length} asks in 150 s`);
});

/** The walk's scrolling (B-547): each pass the row is on screen ~1 s, then away ~6 s. */
const scrollPasses = async (
    m: Modules,
    cache: Cache,
    request: Request,
    net: ReturnType<typeof fakeNet>,
    totalMs: number,
) => {
    const states: string[][] = [];
    for (let at = 0; at < totalMs; at += 7000) {
        const e = element(m, cache, request);
        await net.advance(1000);
        states.push([...e.states]);
        e.unmount();
        await net.advance(6000, 500);
    }
    return states;
};

test('b547_an_always_empty_cover_in_a_scrolled_list_runs_out_and_is_remembered', async (t) => {
    // Walk W2 on 0279d052: 12 asks in 166 s with the tint every pass, never remembered. Each
    // remount waited for the next ask, the 150 s window ended before the 9th, and a fresh
    // schedule started. Ruling 13: the schedule ends on its asks, not its window.
    const m = (await load())!;
    const delays = await delaysOf();
    const net = fakeNet(t, () => 'empty');
    const cache = newCache(m);
    const request = coverOf('http://b547.test', 'always-empty');
    const passes = await scrollPasses(m, cache, request, net, 200_000);
    const asks = net.asked('always-empty');
    assert.equal(asks.length, delays.length + 1, `${asks.length} asks in 200 s`);
    assert.deepEqual(tooSoon(asks, delays), [], 'asked twice within one delay step');
    assert.deepEqual([...new Set(passes.at(-1))], ['error'], 'the last pass still shows the tint');
    assert.ok(
        (cache as unknown as { failures: { failed: (key: string) => boolean } }).failures.failed(
            request.cacheKey,
        ),
        'not remembered as exhausted',
    );
    for (let i = 0; i < 3; i += 1) {
        const states = await mountOnce(m, cache, request, net);
        assert.deepEqual([...new Set(states)], ['error'], `return ${i}: ${states.join(' > ')}`);
    }
    assert.equal(net.asked('always-empty').length, delays.length + 1, 'asked again on a return');
});

test('b547_a_cover_empty_twice_then_an_image_loads_in_a_scrolled_list', async (t) => {
    const m = (await load())!;
    const net = fakeNet(t, (_id, n) => (n <= 2 ? 'empty' : 'image'));
    const cache = newCache(m);
    const request = coverOf('http://b547b.test', 'empty-twice');
    const passes = await scrollPasses(m, cache, request, net, 30_000);
    assert.equal(net.asked('empty-twice').length, 3);
    assert.equal(passes.at(-1)!.at(-1), 'loaded', passes.map((p) => p.join('>')).join(' | '));
    assert.ok(cache.peek(request.cacheKey), 'the image is kept');
    assert.ok(
        !(cache as unknown as { failures: { failed: (key: string) => boolean } }).failures.failed(
            request.cacheKey,
        ),
        'remembered as failed',
    );
});
