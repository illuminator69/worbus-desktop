import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { createMessageFocus, inMessage, MESSAGE, MESSAGE_BUTTON } from './message-focus.ts';
import { messageHandlers } from './message-handlers.ts';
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
    assert.match(source, /\.\.\.props,[\s\S]*?autoClose: false,/);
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
        /closeButtonProps: \{ 'aria-label': 'Close', /,
    );
});

/** A page of rows and messages, as far as the focus goes. */
const fakePage = () => {
    const body = {};
    const page = { activeElement: body as unknown, body, buttons: [] as unknown[] };
    const element = (message: null | object = null) => {
        const one = {
            blur: () => void (page.activeElement = body),
            closest: (selector: string) => (selector === MESSAGE ? message : null),
            focus: () => void (page.activeElement = one),
            isConnected: true,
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
    return { element, focus, page };
};

// Walk, 2026-12-24: a message's button was last in the Tab order, out of reach in its eight seconds.
test('f8_goes_to_the_newest_messages_button_and_back', () => {
    const { element, focus, page } = fakePage();
    const row = element();
    row.focus();
    // No message with a button: nothing moves.
    focus.next();
    assert.equal(page.activeElement, row);

    const newer = element({});
    page.buttons = [element({}), newer];
    focus.next();
    assert.equal(page.activeElement, newer);
    assert.equal(focus.back(), true);
    assert.equal(page.activeElement, row);
    // Once: a later press with the mouse sends the focus nowhere.
    assert.equal(focus.back(), false);

    // What had the focus is gone with its page, or nothing had it: the message lets go, or its clock
    // would stand for good.
    row.focus();
    focus.next();
    row.isConnected = false;
    assert.equal(focus.back(), true);
    assert.equal(page.activeElement, page.body);
    focus.next();
    assert.equal(page.activeElement, newer);
    focus.back();
    assert.equal(page.activeElement, page.body);
});

test('f8_inside_a_message_goes_to_the_next_one', () => {
    const { element, focus, page } = fakePage();
    const row = element();
    const [oldest, middle, newest] = [{}, {}, {}];
    const buttons = [element(oldest), element(middle), element(newest)];
    page.buttons = buttons;
    row.focus();
    const reached = [0, 1, 2, 3].map(() => {
        focus.next();
        return buttons.indexOf(page.activeElement as (typeof buttons)[number]);
    });
    assert.deepEqual(reached, [2, 1, 0, 2]);
    // From a message's × as well, and the way back is still the page's.
    element(newest).focus();
    focus.next();
    assert.equal(page.activeElement, buttons[1]);
    focus.back();
    assert.equal(page.activeElement, row);
});

test('a_key_from_inside_a_message_is_known_as_one', () => {
    const { element } = fakePage();
    assert.equal(inMessage(element({}) as unknown as EventTarget), true);
    assert.equal(inMessage(element() as unknown as EventTarget), false);
    // The document and the window have no `closest`.
    assert.equal(inMessage({} as EventTarget), false);
    assert.equal(inMessage(null), false);
});

/** One message's handlers, with what they called. */
const fakeMessage = () => {
    const calls: string[] = [];
    const call = (name: string) => (by?: string) => void calls.push(by ? `${name} ${by}` : name);
    let active: unknown = null;
    const handlers = messageHandlers(
        { hold: call('hold'), release: call('release'), start: call('start'), stop: call('stop') },
        { back: () => !!calls.push('back'), forget: call('forget') },
        () => active,
        call('closed'),
    );
    const button = {};
    const root = { contains: (target: unknown) => target === button };
    const event = (extra: object) => ({ currentTarget: root, target: button, ...extra }) as never;
    return {
        blur: (to: unknown, now: unknown) => {
            active = now;
            handlers.onBlur?.(event({ relatedTarget: to }));
        },
        button,
        calls,
        handlers,
        key: (key: string) => {
            let stopped = false;
            handlers.onKeyDown?.(event({ key, stopPropagation: () => (stopped = true) }));
            return stopped;
        },
    };
};

// Review, 2026-12-24: it kept every key, so F8 and the player's keys did nothing there.
test('a_message_keeps_only_the_keys_it_uses', () => {
    const { calls, key } = fakeMessage();
    assert.deepEqual(['Enter', ' ', 'Escape', 'F8', 'Tab', 'k', 'MediaPlayPause'].map(key), [
        true,
        true,
        true,
        false,
        false,
        false,
        false,
    ]);
    assert.deepEqual(calls, ['back']);
});

test('the_focus_holds_a_message_until_it_leaves', () => {
    const { blur, button, calls, handlers } = fakeMessage();
    handlers.onFocus?.({} as never);
    // From the button to the × of the same message.
    blur(button, button);
    assert.deepEqual(calls, ['hold focus']);
    // The window lost the focus and the page did not: the clock runs, the way back stays.
    blur(null, button);
    assert.deepEqual(calls.splice(0), ['hold focus', 'release focus']);
    blur(null, null);
    assert.deepEqual(calls, ['release focus', 'forget']);
});

// Review, 2026-12-24: it closed by its clock with the window in the back, and a press on a later message
// sent the focus to a row from long ago.
test('a_message_that_closes_with_the_focus_takes_the_way_back_along', () => {
    const held = fakeMessage();
    held.handlers.onFocus?.({} as never);
    held.blur(null, held.button);
    held.calls.length = 0;
    held.handlers.onClose?.({} as never);
    assert.deepEqual(held.calls, ['stop', 'forget', 'closed']);

    // Another one closing leaves the way of the message the focus is in.
    const other = fakeMessage();
    other.handlers.onClose?.({} as never);
    assert.deepEqual(other.calls, ['stop', 'closed']);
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

// Review, 2026-12-24: a message on its way out still loses the focus or the pointer.
test('a_closed_message_does_not_start_its_clock_again', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let closed = 0;
    const clock = createCloseClock(8000, () => (closed += 1));
    clock.start();
    clock.hold('focus');
    clock.stop();
    clock.release('focus');
    t.mock.timers.tick(60_000);
    assert.equal(closed, 0);
});

test('a_messages_buttons_keep_escape_from_a_dialog_behind_them', () => {
    const source = read('src/shared/components/toast/toast.tsx');
    // The attribute Mantine's dialogs look for, on what can hold the focus: the button and the ×.
    assert.equal(source.match(/\.\.\.KEEPS_ESCAPE/g)?.length, 2);
    assert.match(source, /messageFocus\.back\(\);\s+hideNotification\(id\);/);
    // In the shortcuts' list, with a key of its own.
    const store = read('src/renderer/store/settings.store.ts');
    assert.equal(store.match(/hotkey: 'f8'/g)?.length, 1);
    assert.match(
        read('src/renderer/features/settings/components/hotkeys/hotkey-manager-settings.tsx'),
        /focusMessage: i18n\.t\(/,
    );
});

// They listen while the key goes down, before the message can keep it.
test('the_apps_own_escape_listeners_leave_a_messages_key_alone', () => {
    for (const file of [
        'components/item-list/row-play-control-popover.tsx',
        'components/item-list/selection-dialog.tsx',
        'features/player/components/device-control.tsx',
        'features/player/components/more-control.tsx',
    ]) {
        assert.match(
            read(`src/renderer/${file}`),
            /key !== 'Escape' \|\| inMessage\(\w+\.target\)/,
            file,
        );
    }
});
