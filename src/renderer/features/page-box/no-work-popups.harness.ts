import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

/**
 * lb-bot's work, saved queues and mixes happen in the page, not in a pop-up window (I-087). A new window in these features is
 * a step back to weigh first: a box in the page (`PageBox`), or a fold in the row it is about.
 *
 *     node --test src/renderer/features/page-box/no-work-popups.harness.ts
 */

const FEATURES = fileURLToPath(new URL('..', import.meta.url));

/** An "are you sure" that takes other people's asks along: the one window that stays. */
const ALLOWED = ['lbbot/components/remove-ask-confirm.tsx'];

const POPUP = /\b(?:openModal|openContextModal)\b|<(?:Confirm)?Modal\b/;

/** Without comments: one may name what the page replaced. */
const code = (source: string): string =>
    source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

test('no_pop_up_window_for_lb_bot_saved_queues_and_mixes', () => {
    const files = [
        'lbbot',
        'discography',
        'library-matches',
        'saved-queues',
        'mixes',
        'moods',
        'home/components/continue-listening-row.tsx',
    ]
        .flatMap((feature) =>
            globSync(feature.endsWith('.tsx') ? feature : `${feature}/**/*.{ts,tsx}`, {
                cwd: FEATURES,
            }),
        )
        .map((file) => file.replaceAll('\\', '/'))
        .filter((file) => !file.endsWith('.harness.ts'));
    assert.ok(files.length > 100, `read only ${files.length} files`);
    const opening = files.filter((file) => POPUP.test(code(readFileSync(FEATURES + file, 'utf8'))));
    assert.deepEqual(opening, ALLOWED);
});
