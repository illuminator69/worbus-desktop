import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

import { menuInputForOpening, menuInputFromPointerType } from './menu-input.ts';

/**
 * I-085 T2:  node --test src/shared/components/context-menu/menu-input.harness.ts
 *
 * A menu is a touch menu when the event that opened it came from a finger or a pen; the mouse menu is
 * what a mouse, a trackpad and an event with no pointer type get.
 */

const read = (path: string) =>
    readFileSync(new URL(`../../../../${path}`, import.meta.url), 'utf8');

test('finger_and_pen_open_the_touch_menu', () => {
    assert.equal(menuInputFromPointerType('touch'), 'touch');
    assert.equal(menuInputFromPointerType('pen'), 'touch');
});

test('mouse_and_unknown_do_not_open_the_touch_menu', () => {
    assert.equal(menuInputFromPointerType('mouse'), 'mouse');
    assert.equal(menuInputFromPointerType(undefined), undefined);
    assert.equal(menuInputFromPointerType(''), undefined);
});

test('controller_reads_pointer_type_before_the_resend', () => {
    const src = read('src/renderer/features/context-menu/context-menu-controller.tsx');
    const read_ = src.indexOf('menuInputFromPointerType(');
    const resend = src.indexOf("new MouseEvent('contextmenu'");
    assert.ok(
        read_ > 0 && resend > 0 && read_ < resend,
        'pointerType is read from the original event first',
    );
    assert.match(src, /<ContextMenu input=\{input\}>/);
});

// Owner's walk 2026-12-17: submenus open beside the menu for a finger too (no drill-in); the touch menu and
// its submenus both have 44 px rows.
test('touch_menu_and_its_submenus_have_rows_of_44px', () => {
    assert.match(
        read('src/shared/components/context-menu/context-menu.module.css'),
        /\[data-input='touch'\] \.item\s*\{\s*min-height: 44px/,
    );
    const src = read('src/shared/components/context-menu/context-menu.tsx');
    assert.match(src, /data-input=\{isTouch \? 'touch' : undefined\}/);
    assert.match(
        src,
        /<RadixContextMenu\.SubContent[^>]*data-input=\{input === 'touch' \? 'touch' : undefined\}/s,
    );
});

test('every_context_menu_offers_select_only_through_select_action', () => {
    const dir = 'src/renderer/features/context-menu/menus';
    const files = readdirSync(new URL(`../../../../${dir}`, import.meta.url)).filter((f) =>
        f.endsWith('-context-menu.tsx'),
    );
    assert.ok(files.length >= 9);
    for (const f of files)
        assert.match(read(`${dir}/${f}`), /<SelectAction \/>/, `${f} has Select`);
    const action = read('src/renderer/features/context-menu/actions/select-action.tsx');
    assert.match(action, /menu\?\.input !== 'touch'/);
});

test('select_mode_acts_as_ctrl_click_and_ends_three_ways', () => {
    // Owner's walk 2026-12-17: leaving puts the rows back (the selection goes), and a press outside the list
    // leaves too; Escape is a menu's first.
    const leave = read('src/renderer/components/item-list/selection-dialog.tsx');
    assert.match(
        leave,
        /const leaveTouchSelecting = [^]*?endTouchSelecting\(internalState\);\s*internalState\.clearSelected\(\);/,
    );
    assert.match(leave, /onClick=\{\(\) => leaveTouchSelecting\(internalState\)\}/);
    assert.match(
        leave,
        /containerRef\.current\?\.contains\(target\)[^]*?leaveTouchSelecting\(internalState\)/,
    );
    assert.match(
        read('src/renderer/components/item-list/helpers/item-list-controls.ts'),
        /event\.ctrlKey \|\| event\.metaKey \|\| isTouchSelecting\(internalState\)/,
    );
    const bar = read('src/renderer/components/item-list/selection-dialog.tsx');
    assert.match(bar, /event\.key !== 'Escape'/);
    assert.match(bar, /action\.doneSelecting/);
    assert.match(bar, /hadSelection/);
    // upstream stopped mounting the selection bar: it is mounted only while Select mode is on
    assert.match(
        read('src/renderer/components/item-list/item-table-list/item-table-list.tsx'),
        /enableSelection && \(\s*<TouchSelectBar containerRef=\{containerRef\}/,
    );
    assert.match(bar, /if \(!isTouchSelecting\) return null/);
    // fix2: and only where selection is on, so Select is never offered where a tap cannot select
    // I1: only a list that mounts the bar offers Select, and the controls pass that list
    assert.match(
        read('src/renderer/components/item-list/helpers/item-list-controls.ts'),
        /selectList: hasSelectBar\(internalState\)/,
    );
    assert.match(bar, /registerSelectBar\(internalState\)/);
});

test('a_keyboard_opening_is_a_mouse_menu_whatever_the_last_opening_was', () => {
    assert.equal(menuInputForOpening('touch', undefined), 'touch');
    assert.equal(menuInputForOpening(undefined, undefined), 'mouse'); // Menu key after a long press
    assert.equal(menuInputForOpening('', undefined), 'mouse');
    assert.equal(menuInputForOpening('mouse', undefined), 'mouse');
    // the controller's re-sent event has no pointer type: the input it was handed stands
    assert.equal(menuInputForOpening(undefined, 'touch'), 'touch');
    assert.equal(menuInputForOpening(undefined, 'mouse'), 'mouse');
});
