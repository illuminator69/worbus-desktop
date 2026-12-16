import assert from 'node:assert/strict';
import test from 'node:test';

import { markFound } from './mark-found.ts';

/** B-319:  node --test src/renderer/features/settings/components/mark-found.harness.ts */

const fakeRow = () => {
    const attrs = new Set<string>();
    return {
        attrs,
        removeAttribute: (n: string) => void attrs.delete(n),
        setAttribute: (n: string) => void attrs.add(n),
    };
};

test('the_mark_is_taken_off_after_its_time', async () => {
    const row = fakeRow();
    markFound(row, 5);
    assert.ok(row.attrs.has('data-settings-found'));
    await new Promise((r) => setTimeout(r, 30));
    assert.ok(!row.attrs.has('data-settings-found'));
});

test('cancel_clears_the_timer_and_the_mark', () => {
    const row = fakeRow();
    const cleared: unknown[] = [];
    const cancel = markFound(row, 1700, {
        clear: (id) => cleared.push(id),
        set: () => 'timer-1',
    });
    assert.ok(row.attrs.has('data-settings-found'));
    cancel();
    assert.deepEqual(cleared, ['timer-1']);
    assert.ok(!row.attrs.has('data-settings-found'));
});
