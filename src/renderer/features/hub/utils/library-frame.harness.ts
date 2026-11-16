import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { libraryFrameAction } from './library-frame.ts';

/**
 * Non-admin asks (2026-11-15), Task D3:
 *   node --test src/renderer/features/hub/utils/library-frame.harness.ts
 *
 * lb-bot announces a wishlist change (an ask, a decision, a withdrawal) with `/lb/notify
 * {"event": "wishlistChanged"}`, and the hub broadcasts it to every user as a `library` frame
 * (PROTOCOL §15.1). It is not a library change: the app re-reads its wishlist (an admin also To
 * fix's counts) and nothing else, where every other `library` frame refreshes the library.
 */

test('a_wishlist_notice_rereads_the_wishlist_only', () => {
    assert.equal(libraryFrameAction({ event: 'wishlistChanged', t: 'library' }), 'wishlist');
});

test('every_other_library_frame_is_a_library_refresh', () => {
    for (const event of [
        'albumPlaced',
        'albumIndexed',
        'artistScanned',
        undefined,
        '',
        7,
        'WishlistChanged',
    ]) {
        assert.equal(libraryFrameAction({ event, t: 'library' }), 'library');
    }
    assert.equal(libraryFrameAction({ t: 'library' }), 'library');
});

test('the_hub_hook_returns_before_the_library_refresh_on_a_wishlist_notice', () => {
    const hook = readFileSync(new URL('../hooks/use-hub.tsx', import.meta.url), 'utf8');
    const start = hook.indexOf("msg.t === 'library'");
    const branch = hook.slice(start, hook.indexOf("msg.t === 'fill'", start));
    const wish = branch.indexOf("libraryFrameAction(msg) === 'wishlist'");
    assert.ok(wish > 0, 'the library branch does not ask libraryFrameAction');
    assert.ok(wish < branch.indexOf('libraryRefresh.current('), 'the refresh runs first');
    assert.ok(wish < branch.indexOf('refreshLbBotOverrides('), 'the overrides re-read runs first');
    // The re-read and nothing after it: without the `return` every notice refreshes the library.
    assert.match(branch, /invalidateWishlistReads\(\);\s*return;/);
});
