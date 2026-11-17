import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { downloadsShown } from '../../../shared/utils/lbbot-mode.ts';
import { albumPageOffer, albumPageState, wishlistControl } from './album-page-state.ts';

/**
 * F7 Task 6: the not-owned album page's shell.
 *
 *     node --test src/renderer/features/discography/album-page-state.harness.ts
 */

const base = {
    available: true,
    hasRgid: true,
    ownedAlbumId: null,
    releasesRead: 'data' as const,
    routeOlder: false,
};

test('an owned album redirects, over everything', () => {
    assert.equal(albumPageState({ ...base, ownedAlbumId: 'al-1' }), 'redirect');
    assert.equal(
        albumPageState({
            ...base,
            available: false,
            ownedAlbumId: 'al-1',
            releasesRead: 'pending',
        }),
        'redirect',
    );
});

test('lb-bot not there and nothing read is unconfigured', () => {
    assert.equal(
        albumPageState({ ...base, available: false, releasesRead: 'pending' }),
        'unconfigured',
    );
    assert.equal(
        albumPageState({ ...base, available: false, releasesRead: 'null' }),
        'unconfigured',
    );
    // Data already cached still draws.
    assert.equal(albumPageState({ ...base, available: false }), 'ready');
});

test('an older lb-bot, a read in flight, and data', () => {
    assert.equal(albumPageState({ ...base, releasesRead: 'null', routeOlder: true }), 'older');
    assert.equal(albumPageState({ ...base, releasesRead: 'pending' }), 'loading');
    assert.equal(albumPageState(base), 'ready');
    // A failed read on a current lb-bot still draws the page; the tracklist says it could not load.
    assert.equal(albumPageState({ ...base, releasesRead: 'null' }), 'ready');
});

test('a link with no release-group id is ready, and the page says so', () => {
    assert.equal(albumPageState({ ...base, hasRgid: false, releasesRead: 'pending' }), 'ready');
});

// Worbus P1 (F2): with downloading off the ready page offers the wishlist and one plain line, never
// Find sources or the request box; on and unknown (an older peer) offer the sources as before.
test('external_page_off_offers_wishlist_not_sources', () => {
    assert.equal(albumPageOffer('ready', downloadsShown('off')), 'wishlistOnly');
    assert.equal(albumPageOffer('ready', downloadsShown('on')), 'sources');
    assert.equal(albumPageOffer('ready', downloadsShown('unknown')), 'sources');
    for (const state of ['loading', 'older', 'redirect', 'unconfigured'] as const) {
        assert.equal(albumPageOffer(state, false), 'none');
        assert.equal(albumPageOffer(state, true), 'none');
    }
});

// Non-admin asks (2026-11-15), Task D2 (B-408's desktop half): a non-admin on a server that gets
// albums is told why there is no Find sources - only an admin can get albums - and never that the
// server is not set up for it. That sentence stays for a server whose mode is off.
test('a_non_admin_on_a_server_that_downloads_is_told_only_an_admin_can', () => {
    const asker = { admin: false, modeShown: downloadsShown('on') };
    // The page gates the sources on the role-folded flag: false for every non-admin.
    assert.equal(albumPageOffer('ready', false, asker), 'adminOnly');
    assert.equal(
        albumPageOffer('ready', false, { admin: false, modeShown: downloadsShown('unknown') }),
        'adminOnly',
    );
    assert.equal(
        albumPageOffer('ready', false, { admin: false, modeShown: downloadsShown('off') }),
        'wishlistOnly',
    );
    // An admin: as before, whatever the mode says.
    assert.equal(albumPageOffer('ready', true, { admin: true, modeShown: true }), 'sources');
    assert.equal(albumPageOffer('ready', false, { admin: true, modeShown: false }), 'wishlistOnly');
    assert.equal(albumPageOffer('loading', false, asker), 'none');
});

const en = JSON.parse(
    readFileSync(new URL('../../../i18n/locales/en.json', import.meta.url), 'utf8'),
) as Record<string, unknown>;

const words = (key: null | string): null | string => {
    if (key === null) return null;
    let node: unknown = en;
    for (const part of key.split('.')) node = (node as Record<string, unknown>)?.[part];
    assert.equal(typeof node, 'string', `en.json has no string at ${key}`);
    return node as string;
};

/** The control as the page shows it: the button, what it does, the line under it, the note. */
const shown = (...args: Parameters<typeof wishlistControl>) => {
    const c = wishlistControl(...args);
    return {
        action: c.action,
        actionLabel: words(c.actionLabel),
        label: words(c.label),
        note: c.note,
        sentence: words(c.sentence),
        tick: c.tick,
    };
};

const ROW = {
    legacy: false,
    mine: false,
    note: '',
    rgid: 'rg-1',
    state: 'wanted' as 'asked' | 'declined' | 'wanted',
};
const ASKER = { admin: false, asksNeedApproval: true, downloadsOn: true };
const ADMIN = { admin: true, asksNeedApproval: true, downloadsOn: true };

test('a_non_admin_asks_for_an_album_and_sees_where_the_ask_stands', () => {
    assert.deepEqual(shown(undefined, ASKER), {
        action: 'ask',
        actionLabel: null,
        label: 'Ask for this album',
        note: '',
        sentence: null,
        tick: false,
    });
    assert.deepEqual(shown({ ...ROW, mine: true, state: 'asked' }, ASKER), {
        action: 'withdraw',
        actionLabel: 'Withdraw',
        label: 'Asked',
        note: '',
        sentence: 'Asked. An admin of this server decides.',
        tick: false,
    });
    // Approved, or somebody else's wanted row: the server looks for it. Only their own can go.
    assert.deepEqual(shown({ ...ROW, mine: true }, ASKER), {
        action: 'withdraw',
        actionLabel: 'Withdraw',
        label: 'On the wishlist',
        note: '',
        sentence: 'On the list. The server is looking for it.',
        tick: true,
    });
    assert.deepEqual(shown(ROW, ASKER), {
        action: null,
        actionLabel: null,
        label: 'On the wishlist',
        note: '',
        sentence: 'On the list. The server is looking for it.',
        tick: true,
    });
    assert.deepEqual(
        shown({ ...ROW, mine: true, note: 'Already on vinyl', state: 'declined' }, ASKER),
        {
            action: 'withdraw',
            actionLabel: 'Withdraw',
            label: 'Declined',
            note: 'Already on vinyl',
            sentence: null,
            tick: false,
        },
    );
});

test('downloading_off_a_wanted_row_is_saved_for_later_never_looking', () => {
    const off = { ...ASKER, downloadsOn: false };
    assert.equal(shown(ROW, off).sentence, 'Saved for when your server can get albums');
    assert.equal(shown(undefined, off).label, 'Ask for this album');
    assert.equal(
        shown({ ...ROW, mine: true, state: 'asked' }, off).sentence,
        'Asked. An admin of this server decides.',
    );
});

test('an_admin_or_approval_off_adds_with_todays_words', () => {
    for (const opts of [ADMIN, { ...ADMIN, downloadsOn: false }]) {
        assert.deepEqual(shown(undefined, opts), {
            action: 'add',
            actionLabel: null,
            label: 'Add to wishlist',
            note: '',
            sentence: null,
            tick: false,
        });
        assert.deepEqual(shown(ROW, opts), {
            action: 'remove',
            actionLabel: 'Remove',
            label: 'On the wishlist',
            note: '',
            sentence: null,
            tick: true,
        });
    }
    const plain = { ...ASKER, asksNeedApproval: false };
    assert.equal(shown(undefined, plain).label, 'Add to wishlist');
    assert.equal(shown(undefined, plain).action, 'add');
    // Their own wanted row says where it stands; only theirs can go (403 not_yours, B-441).
    assert.deepEqual(shown({ ...ROW, mine: true }, plain), {
        action: 'withdraw',
        actionLabel: 'Withdraw',
        label: 'On the wishlist',
        note: '',
        sentence: 'On the list. The server is looking for it.',
        tick: true,
    });
    assert.equal(shown(ROW, plain).action, null);
});

// Fix round, finding 7: an admin's album page says what an ask is, not "On the wishlist" with a
// tick; it is decided on the wishlist page, and Remove stays.
test('an_admins_album_page_names_an_ask_and_a_decline', () => {
    assert.deepEqual(shown({ ...ROW, state: 'asked' }, ADMIN), {
        action: 'remove',
        actionLabel: 'Remove',
        label: 'Asked',
        note: '',
        sentence: 'Waiting for an admin to approve or decline.',
        tick: false,
    });
    assert.deepEqual(shown({ ...ROW, note: 'Already on vinyl', state: 'declined' }, ADMIN), {
        action: 'remove',
        actionLabel: 'Remove',
        label: 'Declined',
        note: 'Already on vinyl',
        sentence: null,
        tick: false,
    });
});

// Fix round, Ruling 17: an lb-bot before asks (its rows carry no `state`): today's control, Remove
// for everyone, no ask copy.
test('an_old_lbbot_entry_keeps_todays_control', () => {
    const old = { admin: false, asksNeedApproval: false, downloadsOn: true };
    const legacy = { ...ROW, legacy: true };
    assert.equal(shown(undefined, old).label, 'Add to wishlist');
    for (const opts of [old, ASKER, ADMIN]) {
        assert.deepEqual(shown(legacy, opts), {
            action: 'remove',
            actionLabel: 'Remove',
            label: 'On the wishlist',
            note: '',
            sentence: null,
            tick: true,
        });
    }
});
