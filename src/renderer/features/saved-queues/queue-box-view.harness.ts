import assert from 'node:assert/strict';
import test from 'node:test';

import { queueBoxView, readQueueBoxView } from './utils/queue-box-view.ts';

/**
 *     node --test src/renderer/features/saved-queues/queue-box-view.harness.ts
 */

test('a_queue_id_with_a_colon_comes_back_whole', () => {
    for (const saving of [true, false]) {
        assert.deepEqual(readQueueBoxView(queueBoxView('q:save:1', { saving })), {
            id: 'q:save:1',
            saving,
        });
    }
});

test('a_closed_box_asks_for_nothing', () => {
    assert.equal(readQueueBoxView(''), null);
});
