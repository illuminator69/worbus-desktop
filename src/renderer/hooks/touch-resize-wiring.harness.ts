import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * I-085 T5:  node --test src/renderer/hooks/touch-resize-wiring.harness.ts
 *
 * Source guards: every resize handle a mouse can drag registers with the touch-edge hook, and the sidebar
 * playlist moves are offered in the touch menu only and call what the drops call.
 */

const read = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8');

test('the_three_resize_handles_register_a_touch_edge', () => {
    assert.match(
        read('src/renderer/features/shared/components/resize-handle.tsx'),
        /useTouchResizeEdge\(/,
    );
    assert.match(
        read('src/renderer/components/item-list/item-table-list/item-table-list-column.tsx'),
        /useTouchResizeEdge\(handleRef/,
    );
    assert.match(
        read('src/renderer/components/item-list/item-detail-list/item-detail-list.tsx'),
        /useTouchResizeEdge\(handleRef/,
    );
});

test('the_touch_zone_is_decided_by_pointer_type_not_by_a_wider_handle', () => {
    const hook = read('src/renderer/hooks/use-touch-resize-edge.ts');
    assert.match(hook, /event\.pointerType !== 'pen'/);
    assert.match(hook, /'touchstart'/);
    // tap versus drag: nothing starts on the press, and only a cancelable first move is cancelled
    assert.match(hook, /decideEdgeDrag\(/);
    assert.doesNotMatch(hook, /'touchstart',\s*\(event\) => \{[^]*?preventDefault/);
    assert.doesNotMatch(
        read('src/renderer/features/shared/components/resize-handle.module.css'),
        /12px/,
    );
});

test('sidebar_playlist_moves_are_touch_only_and_reuse_the_drop_paths', () => {
    const action = read(
        'src/renderer/features/context-menu/actions/sidebar-playlist-move-action.tsx',
    );
    assert.match(action, /menu\?\.input !== 'touch'/);
    const list = read('src/renderer/features/sidebar/components/sidebar-playlist-list.tsx');
    assert.match(list, /folderMoveMutation\s*\.mutateAsync/);
    assert.match(list, /buildPlaylistNameInFolder\(/);
    assert.match(list, /handleReorder\(\[playlist\.id\]/);
});

test('a_second_finger_ends_a_started_resize_instead_of_leaving_it_armed', () => {
    const hook = read('src/renderer/hooks/use-touch-resize-edge.ts');
    const touchstart = hook.slice(hook.indexOf("'touchstart'"), hook.indexOf("'touchmove'"));
    assert.match(touchstart, /endPress\(\);/);
    assert.doesNotMatch(touchstart, /press = null;\s+const touch/);
});
