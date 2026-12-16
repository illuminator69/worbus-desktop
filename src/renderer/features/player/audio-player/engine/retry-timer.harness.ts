import assert from 'node:assert/strict';
import test from 'node:test';

import { createRetryTimer, type TimerFns } from './retry-timer.ts';

/**
 * B-413:  node --test src/renderer/features/player/audio-player/engine/retry-timer.harness.ts
 */

/** A fake clock: `advance(ms)` runs what is due, in order. */
const fakeClock = () => {
    let now = 0;
    let next = 1;
    const tasks = new Map<number, { at: number; run: () => void }>();
    const timers: TimerFns<number> = {
        clearTimeout: (id) => void tasks.delete(id),
        setTimeout: (run, ms) => {
            const id = next++;
            tasks.set(id, { at: now + ms, run });
            return id;
        },
    };
    return {
        advance: (ms: number) => {
            const to = now + ms;
            for (;;) {
                const due = [...tasks.entries()]
                    .filter(([, t]) => t.at <= to)
                    .sort((a, b) => a[1].at - b[1].at)[0];
                if (!due) break;
                tasks.delete(due[0]);
                now = due[1].at;
                due[1].run();
            }
            now = to;
        },
        timers,
    };
};

test('a retry runs once after its delay', () => {
    const clock = fakeClock();
    const timer = createRetryTimer(clock.timers);
    const calls: string[] = [];
    timer.schedule(() => calls.push('load+play'), 1000);
    assert.equal(timer.pending(), true);
    clock.advance(999);
    assert.deepEqual(calls, []);
    clock.advance(1);
    assert.deepEqual(calls, ['load+play']);
    assert.equal(timer.pending(), false);
});

test('unmount: scheduled, cancelled, 2,000 ms later no load() and no play()', () => {
    const clock = fakeClock();
    const timer = createRetryTimer(clock.timers);
    const calls: string[] = [];
    timer.schedule(() => calls.push('load', 'play'), 1000);
    timer.cancel(); // the component's cleanup
    clock.advance(2000);
    assert.deepEqual(calls, []);
    timer.cancel(); // twice is harmless
});

test('a new schedule replaces the pending one instead of doubling it', () => {
    const clock = fakeClock();
    const timer = createRetryTimer(clock.timers);
    const calls: string[] = [];
    timer.schedule(() => calls.push('first'), 1000);
    clock.advance(500);
    timer.schedule(() => calls.push('second'), 1000);
    clock.advance(5000);
    assert.deepEqual(calls, ['second']);
});
