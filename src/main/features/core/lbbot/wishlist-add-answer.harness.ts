import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { wishlistNewlyAdded } from './wishlist-add-answer.ts';

/**
 * Discovery stage 2 (re-review item 2): `lbbot-wishlist-add` answers `data` = the album was newly
 * put on the wishlist. lb-bot answers an album already on it `ok` with `added: false`, and "Get
 * this artist" must never count that as "Added".
 *
 *     node --test src/main/features/core/lbbot/wishlist-add-answer.harness.ts
 */

test('an_album_already_listed_is_not_newly_added', () => {
    assert.equal(wishlistNewlyAdded({ data: { added: false, ok: true }, ok: true }), false);
});

test('a_new_album_is_added', () => {
    assert.equal(wishlistNewlyAdded({ data: { added: true, ok: true }, ok: true }), true);
    // An lb-bot that sends no `added` (older than it): as before, an `ok` is an add.
    assert.equal(wishlistNewlyAdded({ data: { ok: true }, ok: true }), true);
    assert.equal(wishlistNewlyAdded({ data: null, ok: true }), true);
});

test('a_refusal_is_not_an_add', () => {
    assert.equal(wishlistNewlyAdded({ data: null, ok: false }), false);
    assert.equal(wishlistNewlyAdded({ data: { added: true }, ok: false }), false);
});

test('the_handler_answers_through_it', () => {
    // index.ts imports electron, so the handler itself cannot run here: its `data` is pinned to
    // this function by reading the source. Walk merge (2026-11-17): the answer is asks' write
    // (`wishlistWrite`), and its `added` is this function's.
    const src = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
    const handler = /'lbbot-wishlist-add',[\s\S]*?\n\);/.exec(src);
    assert.ok(handler, 'the handler');
    assert.match(handler[0], /added: wishlistNewlyAdded\(result\)/);
});
