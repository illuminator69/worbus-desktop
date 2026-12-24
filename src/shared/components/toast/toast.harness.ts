import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { ACTION_CLOSE_MS, closeAfter } from './toast-close.ts';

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
    assert.deepEqual(closeAfter(undefined, true), { autoClose: ACTION_CLOSE_MS });
    assert.deepEqual(closeAfter(15000, true), { autoClose: 15000 });
    assert.deepEqual(closeAfter(false, true), { autoClose: false });
    // Nothing to say is no key, so Mantine's own default stands.
    assert.deepEqual(Object.keys(closeAfter(undefined, false)), []);
    // After the caller's props, or an explicit `autoClose: undefined` would win over it.
    const source = read('src/shared/components/toast/toast.tsx');
    assert.match(source, /\.\.\.props,\s+\.\.\.closeAfter\(autoClose, !!action\),/);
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
