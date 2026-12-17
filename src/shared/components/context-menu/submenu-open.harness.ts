import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { clickOpensSubmenu, submenuOpenAllowed } from './submenu-open.ts';

/**
 * I-085 T1:  node --test src/shared/components/context-menu/submenu-open.harness.ts
 *
 * A submenu opens by a touch or pen tap and by the keyboard; mouse movement is left to the 150 ms hover
 * timers (a Radix open caused by pointer movement, or by an unknown cause, is ignored).
 */

test('submenu_open_allowed_by_touch_pen_and_keys', () => {
    assert.equal(submenuOpenAllowed('touch'), true);
    assert.equal(submenuOpenAllowed('pen'), true);
    assert.equal(submenuOpenAllowed('key'), true);
});

test('submenu_open_ignored_for_mouse_and_unknown_cause', () => {
    assert.equal(submenuOpenAllowed('mouse'), false);
    assert.equal(submenuOpenAllowed(undefined), false);
    assert.equal(submenuOpenAllowed('whatever'), false);
});

test('every_radix_sub_lives_in_context_menu_tsx', () => {
    const files = execFileSync(
        'git',
        [
            'grep',
            '-l',
            '-E',
            'RadixContextMenu\\.Sub|ContextMenu\\.Sub(Trigger|Content)?\\b|react-context-menu',
            '--',
            'src',
        ],
        {
            cwd: new URL('../../../../', import.meta.url),
            encoding: 'utf8',
        },
    )
        .split('\n')
        .filter(Boolean)
        .filter((f) => !f.endsWith('.harness.ts'));
    const usesSub = files.filter((f) =>
        /\bSub(Trigger|Content)?\b/.test(
            readFileSync(new URL(`../../../../${f}`, import.meta.url), 'utf8'),
        ),
    );
    for (const f of usesSub) {
        assert.equal(
            f,
            'src/shared/components/context-menu/context-menu.tsx',
            `${f} uses a Radix submenu outside context-menu.tsx`,
        );
    }
    assert.deepEqual(usesSub, ['src/shared/components/context-menu/context-menu.tsx']);
});

test('context_menu_sub_has_an_open_change_guard', () => {
    const src = readFileSync(new URL('./context-menu.tsx', import.meta.url), 'utf8');
    assert.match(src, /<RadixContextMenu\.Sub[^>]*onOpenChange=/s);
    assert.match(src, /submenuOpenAllowed\(/);
});

// M5: the keyboard keeps the row's own action. Enter and Space click the focused Play row (a click with
// cause 'key'); only a finger's tap is taken over.
test('enter_and_space_keep_the_rows_own_action_a_tap_opens_the_submenu', () => {
    assert.equal(clickOpensSubmenu('key'), false);
    assert.equal(clickOpensSubmenu('mouse'), false);
    assert.equal(clickOpensSubmenu(undefined), false);
    assert.equal(clickOpensSubmenu('touch'), true);
    assert.equal(clickOpensSubmenu('pen'), true);
    // ArrowRight (and Enter on a row that does nothing) opens through Radix, with cause key
    assert.equal(submenuOpenAllowed('key'), true);
});

test('the_click_capture_asks_the_decision_not_the_event_detail', () => {
    const src = readFileSync(new URL('./context-menu.tsx', import.meta.url), 'utf8');
    assert.match(src, /clickOpensSubmenu\(cause\)/);
    assert.doesNotMatch(src, /event\.detail === 0/);
});
