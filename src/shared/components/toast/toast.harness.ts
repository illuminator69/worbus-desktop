import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { createMessageFocus, MESSAGE_BUTTON } from './message-focus.ts';
import { ACTION_CLOSE_MS, closeAfter, createCloseClock } from './toast-close.ts';

/**
 * A message's own click is never the way to what it names: the press on × reaches it too, so closing
 * the message also opened its link. A message has a button (`action`) instead.
 *
 *     node --test src/shared/components/toast/toast.harness.ts
 */

const ROOT = path.resolve(import.meta.dirname, '../../../..');
const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8');

/** The top-level keys of the object literal that starts at `from` (just after its brace). */
const topLevel = (source: string, from: number): string => {
    let depth = 1;
    let text = '';
    for (let at = from; at < source.length && depth > 0; at += 1) {
        const char = source[at];
        if ('{[('.includes(char)) depth += 1;
        else if ('}])'.includes(char)) depth -= 1;
        else if (depth === 1) text += char;
    }
    return text;
};

const callsWithOnClick = (source: string): string[] =>
    [...source.matchAll(/toast\.\w+\(\{/g)]
        .map((call) => topLevel(source, call.index + call[0].length))
        .filter((keys) => /(^|[\s,])onClick\b/.test(keys));

test('no_message_is_itself_a_button', () => {
    // The reader sees a top-level onClick, and not the one inside `action`.
    assert.equal(callsWithOnClick("toast.info({ message: 'a', onClick: () => {} })").length, 1);
    assert.equal(
        callsWithOnClick("toast.info({ action: { label: 'b', onClick: () => {} }, message: 'a' })")
            .length,
        0,
    );
    const files = execFileSync('git', ['ls-files', 'src/renderer', 'src/shared'], {
        cwd: ROOT,
        encoding: 'utf8',
    })
        .split('\n')
        .filter((file) => /\.tsx?$/.test(file) && !/\.harness\.ts$/.test(file));
    const bad = files.filter((file) => callsWithOnClick(read(file)).length > 0);
    assert.deepEqual(bad, []);
});

test('a_message_with_a_button_stays_long_enough_to_press_it', () => {
    assert.equal(closeAfter(undefined, true), ACTION_CLOSE_MS);
    assert.equal(closeAfter(15000, true), 15000);
    assert.equal(closeAfter(false, true), false);
    assert.equal(closeAfter(undefined, false), 4000);
    // After the caller's props, so none of them can start Mantine's clock.
    const source = read('src/shared/components/toast/toast.tsx');
    assert.match(source, /createCloseClock\(closeAfter\(autoClose, !!action\), /);
    assert.match(source, /\.\.\.props,\s+\.\.\.closing\(clock, onClose\),/);
});

test('two_shares_in_a_row_each_keep_their_own_link', () => {
    // Mantine drops a second message with the id of one still up, and with it the new link.
    const source = read('src/renderer/features/sharing/components/share-item-context-modal.tsx');
    assert.doesNotMatch(source, /id: '[\w-]*toast'/);
});

test('pressing_the_button_hides_its_own_message', () => {
    const source = read('src/shared/components/toast/toast.tsx');
    // The type refuses the whole-message click as well.
    assert.match(source, /Omit<NotificationData, 'message' \| 'onClick'>/);
    assert.match(source, /hideNotification\(id\);\s+action\.onClick\(\);/);
});

test('a_message_opens_a_page_without_a_router_hook', () => {
    // `useFillAnnouncements` runs above <HashRouter>, where `useNavigate` throws.
    for (const file of [
        'src/renderer/utils/open-app-path.ts',
        'src/renderer/features/lbbot/hooks/use-fill-announcements.ts',
    ]) {
        assert.doesNotMatch(read(file), /useNavigate\(|useLocation\(|from 'react-router'/, file);
    }
});

test('the_close_button_has_a_name', () => {
    assert.match(
        read('src/shared/components/toast/toast.tsx'),
        /closeButtonProps: \{ 'aria-label': 'Close' \}/,
    );
});

// Walk, 2026-12-24: a message's button was last in the Tab order, out of reach in its eight seconds.
test('f8_goes_to_the_newest_messages_button_and_back', () => {
    const body = {};
    const page = { activeElement: body as unknown, body, buttons: [] as unknown[] };
    const element = (isConnected = true) => {
        const one = {
            blur: () => void (page.activeElement = body),
            focus: () => void (page.activeElement = one),
            isConnected,
        };
        return one;
    };
    const focus = createMessageFocus(() => ({
        ...page,
        querySelectorAll: (selector) => {
            assert.equal(selector, MESSAGE_BUTTON);
            return page.buttons as ArrayLike<ReturnType<typeof element>>;
        },
    }));
    const row = element();
    row.focus();
    // No message with a button: nothing moves.
    focus.toNewest();
    assert.equal(page.activeElement, row);

    const [older, newer] = [element(), element()];
    page.buttons = [older, newer];
    focus.toNewest();
    assert.equal(page.activeElement, newer);
    // Again, from inside a message: the way back is still the page's.
    focus.toNewest();
    assert.equal(focus.back(), true);
    assert.equal(page.activeElement, row);
    // Once: a later press with the mouse sends the focus nowhere.
    assert.equal(focus.back(), false);

    // What had the focus is gone with its page, or nothing had it: the message lets go, or its clock
    // would stand for good.
    row.focus();
    focus.toNewest();
    row.isConnected = false;
    assert.equal(focus.back(), true);
    assert.equal(page.activeElement, body);
    focus.toNewest();
    assert.equal(page.activeElement, newer);
    focus.back();
    assert.equal(page.activeElement, body);
});

// Walk, 2026-12-24: it closed under the focus. Mantine starts two timers and can stop only one.
test('a_message_waits_while_the_focus_or_the_pointer_is_on_it', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let closed = 0;
    const clock = createCloseClock(8000, () => (closed += 1));
    clock.start();
    t.mock.timers.tick(5000);
    clock.hold('focus');
    clock.hold('pointer');
    t.mock.timers.tick(60_000);
    clock.release('pointer');
    t.mock.timers.tick(60_000);
    assert.equal(closed, 0);
    clock.release('focus');
    t.mock.timers.tick(7999);
    assert.equal(closed, 0, 'its whole time again');
    t.mock.timers.tick(1);
    assert.equal(closed, 1);

    const stays = createCloseClock(false, () => (closed += 1));
    stays.start();
    t.mock.timers.tick(60_000);
    assert.equal(closed, 1);
});

test('the_messages_events_reach_its_clock', () => {
    const source = read('src/shared/components/toast/toast.tsx');
    assert.match(source, /autoClose: false,/);
    assert.match(source, /onOpen: \(\) => clock\.start\(\),/);
    assert.match(source, /onFocus: \(\) => clock\.hold\('focus'\),/);
    assert.match(source, /onBlur: [\s\S]*?clock\.release\('focus'\);/);
    assert.match(source, /event\.key === 'Escape'\) messageFocus\.back\(\);/);
    assert.match(source, /messageFocus\.back\(\);\s+hideNotification\(id\);/);
    // In the shortcuts' list, with a key of its own.
    const store = read('src/renderer/store/settings.store.ts');
    assert.equal(store.match(/hotkey: 'f8'/g)?.length, 1);
    assert.match(
        read('src/renderer/features/settings/components/hotkeys/hotkey-manager-settings.tsx'),
        /focusMessage: i18n\.t\(/,
    );
});
