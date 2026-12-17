import assert from 'node:assert/strict';
import test from 'node:test';

import {
    autoScrollDirection,
    dropEdge,
    dropStillValid,
    resolveDrop,
    rowIndexFromKey,
} from './touch-reorder-math.ts';

/** I-085 T3:  node --test src/renderer/components/item-list/helpers/touch-reorder-math.harness.ts */

const rows = [0, 1, 2].map((i) => ({ height: 40, key: `t:r1:-${i}`, top: 100 + i * 40 }));

test('drop_edge_is_the_half_of_the_row_under_the_finger', () => {
    assert.equal(dropEdge(110, 100, 40), 'top');
    assert.equal(dropEdge(121, 100, 40), 'bottom');
    assert.equal(dropEdge(120, 100, 40), 'top');
});

test('drop_resolves_row_and_edge_and_clamps_past_the_mounted_rows', () => {
    assert.deepEqual(resolveDrop(rows, 145), { edge: 'top', key: 't:r1:-1' });
    assert.deepEqual(resolveDrop(rows, 175), { edge: 'bottom', key: 't:r1:-1' });
    assert.deepEqual(resolveDrop(rows, 10), { edge: 'top', key: 't:r1:-0' });
    assert.deepEqual(resolveDrop(rows, 999), { edge: 'bottom', key: 't:r1:-2' });
    assert.equal(resolveDrop([], 50), null);
});

test('auto_scroll_within_40px_of_either_edge', () => {
    assert.equal(autoScrollDirection(120, 100, 700), -1);
    assert.equal(autoScrollDirection(670, 100, 700), 1);
    assert.equal(autoScrollDirection(400, 100, 700), 0);
});

test('row_index_from_a_key_with_dashes_in_the_table_id', () => {
    assert.equal(rowIndexFromKey(':r1a-b:-12'), 12);
    assert.equal(rowIndexFromKey('nope'), -1);
});

test('a_replaced_queue_cancels_the_drop', () => {
    assert.equal(dropStillValid(['a'], 'c', ['a', 'b', 'c']), true);
    assert.equal(dropStillValid(['a'], 'a', ['a', 'b']), false); // on itself
    assert.equal(dropStillValid(['a'], 'c', ['x', 'y', 'c']), false); // source gone
    assert.equal(dropStillValid(['a'], 'z', ['a', 'b']), false); // target gone
    assert.equal(dropStillValid([], 'b', ['a', 'b']), false);
});

// The guards below read the source: they fail when the behaviour they describe is taken out.
import { readFileSync } from 'node:fs';

const read = (path: string) =>
    readFileSync(new URL(`../../../../../${path}`, import.meta.url), 'utf8');

test('queue_lists_mount_the_touch_reorder_only_for_queue_rows_with_drag_on', () => {
    const table = read('src/renderer/components/item-list/item-table-list/item-table-list.tsx');
    assert.match(
        table,
        /itemType === LibraryItem\.QUEUE_SONG && enableDrag && \(\s*<TouchQueueReorder/,
    );
});

test('touch_reorder_drops_through_the_players_move_and_cancels_on_the_three_events', () => {
    const src = read('src/renderer/components/item-list/item-table-list/touch-queue-reorder.tsx');
    assert.match(
        src,
        /playerContext\.moveSelectedTo\(state\.items, state\.target\.edge, targetItem\._uniqueId\)/,
    );
    assert.match(src, /onPointerCancel=\{\(\) => finish\(false\)\}/);
    assert.match(src, /window\.addEventListener\('blur'/);
    assert.match(src, /dropStillValid\(/);
    assert.match(src, /isFingerOrPen\(event\.pointerType\)/);
    assert.match(
        read('src/renderer/components/item-list/item-table-list/touch-queue-reorder.module.css'),
        /touch-action: none/,
    );
});

test('only_a_finger_or_pen_sets_data_touched', () => {
    const src = read('src/renderer/components/item-list/helpers/touched.ts');
    assert.match(src, /if \(!isFingerOrPen\(event\.pointerType\)\) return;/);
});
