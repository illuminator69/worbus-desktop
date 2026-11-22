import assert from 'node:assert/strict';
import test from 'node:test';

/**
 * Cover verify M1 (owner report 2026-11-22):
 *   node --test src/shared/components/image/image-failure-memory.harness.ts
 *
 * The Fresh shelf's two covers whose thumbnails do not exist yet (307 -> 302 -> 404, ~1.6 s) were
 * asked again, with ~2 s of loading tint, every time their tile came back into view: nothing
 * remembered a failure. The failure memory keeps a definite failure 30 min and an exhausted
 * empty-answer schedule 5 min, bounded, keyed like the memory cache, and forgets the items a cover
 * change names (B-428's `forgetItems`).
 */
type Memory = {
    failed: (key: string, now?: number) => boolean;
    forgetItems: (ids: Iterable<string>) => void;
    remember: (key: string, kind: 'definite' | 'exhausted', now?: number) => void;
    size: () => number;
};
type Module = {
    EXHAUSTED_MEMORY_MS: number;
    FAILURE_MEMORY_MAX_KEYS: number;
    FAILURE_MEMORY_MS: number;
    ImageFailureMemory: new (options?: { idOf?: (key: string) => string }) => Memory;
};

const load = async () =>
    (await import('./image-failure-memory.ts').catch(() => null)) as Module | null;

const MIN = 60_000;

test('the_ttls_are_the_plans', async () => {
    const m = await load();
    assert.ok(m, 'no failure memory: a failed cover is asked again on every mount');
    assert.equal(m.FAILURE_MEMORY_MS, 30 * MIN);
    assert.equal(m.EXHAUSTED_MEMORY_MS, 5 * MIN);
    assert.equal(m.FAILURE_MEMORY_MAX_KEYS, 2000);
});

test('a_definite_failure_is_remembered_30_min', async () => {
    const m = (await load())!;
    assert.ok(m, 'no failure memory');
    const memory = new m.ImageFailureMemory();
    memory.remember('k', 'definite', 0);
    assert.equal(memory.failed('k', 1), true);
    assert.equal(memory.failed('k', 30 * MIN - 1), true);
    assert.equal(memory.failed('k', 30 * MIN), false, 'past 30 min it is asked again');
    assert.equal(memory.size(), 0, 'an expired key is dropped');
    assert.equal(memory.failed('other', 1), false);
});

test('an_exhausted_schedule_is_remembered_5_min', async () => {
    const m = (await load())!;
    assert.ok(m, 'no failure memory');
    const memory = new m.ImageFailureMemory();
    memory.remember('k', 'exhausted', 0);
    assert.equal(memory.failed('k', 5 * MIN - 1), true);
    assert.equal(memory.failed('k', 5 * MIN), false);
});

test('the_cap_drops_the_oldest', async () => {
    const m = (await load())!;
    assert.ok(m, 'no failure memory');
    const memory = new m.ImageFailureMemory();
    for (let i = 0; i <= m.FAILURE_MEMORY_MAX_KEYS; i += 1) memory.remember(`k${i}`, 'definite', i);
    assert.equal(memory.size(), m.FAILURE_MEMORY_MAX_KEYS);
    assert.equal(memory.failed('k0', 10_000), false, 'the oldest went first');
    assert.equal(memory.failed('k1', 10_000), true);
    assert.equal(memory.failed(`k${m.FAILURE_MEMORY_MAX_KEYS}`, 10_000), true);
    // Remembered again: the newest, so not the next to go.
    memory.remember('k1', 'definite', 20_000);
    memory.remember('extra', 'definite', 20_001);
    assert.equal(memory.failed('k1', 20_002), true);
    assert.equal(memory.failed('k2', 20_002), false);
});

test('forget_items_clears_every_size_of_the_named_items', async () => {
    const m = (await load())!;
    assert.ok(m, 'no failure memory');
    const idOf = (key: string) => key.split(':')[3] ?? key;
    const memory = new m.ImageFailureMemory({ idOf });
    memory.remember('subsonic:srv::al-1:80', 'definite', 0);
    memory.remember('subsonic:srv::al-1:300', 'exhausted', 0);
    memory.remember('subsonic:srv::al-2:80', 'definite', 0);
    memory.forgetItems(['al-1']);
    assert.equal(memory.failed('subsonic:srv::al-1:80', 1), false);
    assert.equal(memory.failed('subsonic:srv::al-1:300', 1), false);
    assert.equal(memory.failed('subsonic:srv::al-2:80', 1), true, 'another item stays');
});
