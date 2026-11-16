import assert from 'node:assert/strict';
import test from 'node:test';

import { popularLine } from './popular-line.ts';

/**
 * Ruling 13: "Popular" joins the card's existing bottom text line as plain text.
 *
 *     node --test src/renderer/features/discography/popular-line.harness.ts
 */

test('the_word_joins_the_line', () => {
    assert.equal(popularLine('2019', 'Popular'), '2019 · Popular');
    assert.equal(popularLine(2019, 'Popular'), '2019 · Popular');
});

test('an_empty_line_is_the_word_alone', () => {
    assert.equal(popularLine('', 'Popular'), 'Popular');
    assert.equal(popularLine(null, 'Popular'), 'Popular');
    assert.equal(popularLine(undefined, 'Popular'), 'Popular');
});
