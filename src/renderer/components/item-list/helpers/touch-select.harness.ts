import assert from 'node:assert/strict';
import test from 'node:test';

import {
    endTouchSelecting,
    hasSelectBar,
    isTouchSelecting,
    registerSelectBar,
    startTouchSelecting,
} from './touch-select.ts';

/** I-085 fix I1:  node --test src/renderer/components/item-list/helpers/touch-select.harness.ts */

test('select_is_offered_only_for_a_list_that_has_the_bar', () => {
    const grid = {};
    const table = {};
    const unregister = registerSelectBar(table);
    assert.equal(hasSelectBar(grid), false);
    assert.equal(hasSelectBar(table), true);
    assert.equal(hasSelectBar(undefined), false);
    unregister();
    assert.equal(hasSelectBar(table), false);
});

test('the_mode_belongs_to_one_list', () => {
    const a = {};
    const b = {};
    startTouchSelecting(a);
    assert.equal(isTouchSelecting(a), true);
    assert.equal(isTouchSelecting(b), false);
    assert.equal(isTouchSelecting(), true);
    endTouchSelecting(b); // another list cannot end it
    assert.equal(isTouchSelecting(a), true);
    endTouchSelecting(a);
    assert.equal(isTouchSelecting(), false);
});

test('leaving_the_list_ends_its_mode', () => {
    const table = {};
    const unregister = registerSelectBar(table);
    startTouchSelecting(table);
    unregister(); // the table unmounts (a page change)
    assert.equal(isTouchSelecting(), false);
});

// Owner's walk 2026-12-17: Select seemed to do nothing. A tap on a row's title or artist (links) opened
// their page instead of selecting. In Select mode both table cell kinds take a tap on any of the row's
// controls as a selection.
test('in_select_mode_a_tap_on_a_rows_link_selects_the_row', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync(
        new URL('../item-table-list/item-table-list-column.tsx', import.meta.url),
        'utf8',
    );
    const guards = src.match(
        /onClickCapture=\{\(event\) => \{[^]*?selectsInsteadOfControl\(event, props\.internalState\)[^]*?props\.controls\.onClick\?\.\(/g,
    );
    assert.equal(guards?.length, 2);
    assert.match(src, /const selectsInsteadOfControl = [^]*?isTouchSelecting\(internalState\)/);
});
