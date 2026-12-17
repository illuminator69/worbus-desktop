import assert from 'node:assert/strict';
import test from 'node:test';

import { buildRowModel } from '../item-table-list/hooks/table-row-model.ts';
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

// C1: a grouped queue has group header rows between the songs; the row under the finger is a row of the
// table's own model, not data[rowIndex - 1].
test('grouped_queue_rows_map_to_the_song_under_the_finger_first_and_last_group_too', () => {
    const songs = ['a', 'b', 'c', 'd', 'e', 'f'];
    const model = buildRowModel(songs, false, [
        { itemCount: 3 },
        { itemCount: 1 },
        { itemCount: 2 },
    ]);
    // rows: 0 H1, 1 a, 2 b, 3 c, 4 H2, 5 d, 6 H3, 7 e, 8 f
    const at = (key: string) => model[rowIndexFromKey(key)] ?? null;
    assert.equal(at('t-0'), null);
    assert.equal(at('t-1'), 'a');
    assert.equal(at('t-3'), 'c');
    assert.equal(at('t-4'), null);
    assert.equal(at('t-5'), 'd');
    assert.equal(at('t-8'), 'f');
    // with the column header row too
    const withHeader = buildRowModel(songs, true, [{ itemCount: 3 }, { itemCount: 3 }]);
    assert.equal(withHeader[0], null);
    assert.equal(withHeader[rowIndexFromKey('x-2')], 'a');
    assert.equal(withHeader[rowIndexFromKey('x-8')], 'f');
    // rows: 0 column header, 1 G1, 2 a, 3 b, 4 c, 5 G2, 6 d: the old `data[row - 1]` said 'd' for row 5's
    // neighbour... and 'c' for row 6; the model says row 6 is 'd'.
    assert.equal(withHeader[5], null);
    assert.equal(withHeader[6], 'd');
    assert.notEqual(songs[6 - 1], withHeader[6]);
});

test('a_finger_over_a_group_header_row_snaps_to_the_nearest_song_edge', () => {
    // songs at rows 1 and 3, a group header row (not measured) at top 140..180 between them
    const measured = [
        { height: 40, key: 't-1', top: 100 },
        { height: 40, key: 't-3', top: 180 },
    ];
    assert.deepEqual(resolveDrop(measured, 150), { edge: 'bottom', key: 't-1' });
    assert.deepEqual(resolveDrop(measured, 175), { edge: 'top', key: 't-3' });
});

test('the_reorder_asks_the_tables_row_model_not_its_own_arithmetic', () => {
    const src = readFileSync(
        new URL('../item-table-list/touch-queue-reorder.tsx', import.meta.url),
        'utf8',
    );
    assert.match(src, /getRowItemRef\.current\(index\)/);
    assert.doesNotMatch(src, /enableHeader/);
});

// The guards below read the source: they fail when the behaviour they describe is taken out.
import { readFileSync } from 'node:fs';

import {
    contextMenuDuringDrag,
    HOLD_SLOP_PX,
    HOLD_TO_DRAG_MS,
    movedPastSlop,
} from './touch-reorder-math.ts';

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
    assert.match(src, /const onPointerCancel = [^]*?finishRef\.current\(false\)/);
    assert.match(src, /window\.addEventListener\('blur'/);
    // M1: the listener that is removed is the one that was added, on every path including unmount
    assert.match(src, /window\.removeEventListener\('blur', blurListener\.current\)/);
    assert.doesNotMatch(src, /removeEventListener\('blur', onBlurRef/);
    // M8: the reveal does not stay on a row that now holds another song
    assert.match(src, /touchedSongId/);
    assert.match(src, /dropStillValid\(/);
    assert.match(src, /isFingerOrPen\(event\.pointerType\)/);
});

// Owner's walk 2026-12-17: the row itself is dragged (no handle), and scrolling is kept: a finger that rests
// picks the row up, one that moves first scrolls. Once up, the list's touchmove is cancelled, from a listener
// that is there before the touch begins (else the browser does not wait for it), and also on the touch's own
// element, which the list may unmount while scrolling under the finger.
test('a_resting_finger_picks_the_row_up_and_a_moving_one_scrolls', () => {
    assert.ok(HOLD_TO_DRAG_MS >= 200 && HOLD_TO_DRAG_MS < 500);
    assert.equal(movedPastSlop(0, HOLD_SLOP_PX), false);
    assert.equal(movedPastSlop(0, HOLD_SLOP_PX + 1), true);
    assert.equal(contextMenuDuringDrag(true), 'suppress');
    assert.equal(contextMenuDuringDrag(false), 'cancel-drag');
    const src = read('src/renderer/components/item-list/item-table-list/touch-queue-reorder.tsx');
    assert.doesNotMatch(src, /ActionIcon|dragToReorder/);
    assert.match(
        src,
        /root\.addEventListener\('touchmove', cancelTouchMove, \{ passive: false \}\)/,
    );
    assert.match(
        src,
        /touchTarget\?\.addEventListener\('touchmove', cancelTouchMove, \{ passive: false \}\)/,
    );
    // the touch's element is read when the row is picked up, not at pointerdown (which comes before touchstart)
    assert.match(src, /setTimeout\(\(\) => \{[^]*?pointerType === 'touch' \? touchTarget : null/);
    assert.match(src, /movedPastSlop\(event\.clientX - hold\.x, event\.clientY - hold\.y\)/);
});

test('only_a_finger_or_pen_sets_data_touched', () => {
    const src = read('src/renderer/components/item-list/helpers/touched.ts');
    assert.match(
        src,
        /if \(isFingerOrPen\(event\.pointerType\)\) \{\s+ownerMadeBy = setOwner\(next, element\) \? event : null;\s+return;/,
    );
});
