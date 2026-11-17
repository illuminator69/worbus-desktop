import assert from 'node:assert/strict';
import test from 'node:test';

import { iso } from './bidi.ts';

/**
 * Q-073's rule on the desktop (discovery stage 2 review note 9): a name set into a sentence is
 * isolated (U+2068 FIRST STRONG ISOLATE ... U+2069 POP DIRECTIONAL ISOLATE), so a right-to-left
 * name does not reorder the words around it. lb-bot's web UI has the same helper (`web/src/lib/text.js`).
 *
 *     node --test src/shared/utils/bidi.harness.ts
 */

test('a_name_is_isolated', () => {
    assert.equal(iso("צ'רלי מגירה"), "⁨צ'רלי מגירה⁩");
    assert.equal(iso('Kiosk'), '⁨Kiosk⁩');
});

test('nothing_stays_nothing', () => {
    assert.equal(iso(''), '');
    assert.equal(iso(null), '');
    assert.equal(iso(undefined), '');
});
