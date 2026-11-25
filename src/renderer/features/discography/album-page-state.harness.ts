import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { downloadsShown } from '../../../shared/utils/lbbot-mode.ts';
import {
    albumPageLine,
    albumPageOffer,
    albumPageState,
    gapAskControl,
    gapAskRefused,
    HUB_WISHLIST_KIND,
    wishlistControl,
} from './album-page-state.ts';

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
// albums is offered no Find sources, and is never told that the server is not set up for it. That
// sentence stays for a server whose mode is off. (Since gaps and clips D3 the `adminOnly` offer has
// no line of its own: see the last test.)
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

// Gaps and clips (D2): a non-admin asks for an owned album's gaps to be filled, in the gaps box where
// an admin's Fill gaps sits. The box reads its state from the gap (`rgid`, which lb-bot's gap answer
// carries since this round) and the wishlist row for that rgid whose `kind` is "gaps".
const GAP = { rgid: 'rg-1' };
const ASKS_ON = { asksNeedApproval: true, downloadsOn: true, kindOk: true };
const gapRow = (state: 'asked' | 'declined' | 'wanted', more: Partial<typeof ROW> = {}) => ({
    ...ROW,
    kind: 'gaps',
    mine: true,
    state,
    ...more,
});
const gapShown = (...args: Parameters<typeof gapAskControl>) => {
    const c = gapAskControl(...args);
    assert.ok(c, 'the box offers an ask');
    return {
        action: c.action,
        actionLabel: words(c.actionLabel),
        label: words(c.label),
        note: c.note,
        sentence: words(c.sentence),
        tick: c.tick,
    };
};

test('a_non_admin_with_no_ask_yet_is_offered_ask_to_fill_the_gaps', () => {
    for (const entries of [[], undefined, null]) {
        assert.deepEqual(gapShown(GAP, entries, ASKS_ON), {
            action: 'ask',
            actionLabel: null,
            label: 'Ask to fill the gaps',
            note: '',
            sentence: null,
            tick: false,
        });
    }
    // Approval off: the same words (the add is wanted at once).
    assert.equal(
        gapShown(GAP, [], { ...ASKS_ON, asksNeedApproval: false }).label,
        'Ask to fill the gaps',
    );
    assert.equal(gapShown(GAP, [], { ...ASKS_ON, asksNeedApproval: false }).action, 'ask');
    // Another album's row, or this album asked for whole: not this box's ask.
    assert.equal(
        gapShown(GAP, [gapRow('asked', { rgid: 'rg-2' })], ASKS_ON).label,
        'Ask to fill the gaps',
    );
    assert.equal(
        gapShown(GAP, [{ ...gapRow('asked'), kind: 'album' }], ASKS_ON).label,
        'Ask to fill the gaps',
    );
});

test('asked_shows_the_asked_line_and_withdraw', () => {
    assert.deepEqual(gapShown(GAP, [gapRow('asked')], ASKS_ON), {
        action: 'withdraw',
        actionLabel: 'Withdraw',
        label: 'Asked',
        note: '',
        sentence: 'Asked. An admin of this server decides.',
        tick: false,
    });
});

test('wanted_or_approved_says_the_server_is_looking_for_the_missing_tracks', () => {
    assert.deepEqual(gapShown(GAP, [gapRow('wanted')], ASKS_ON), {
        action: 'withdraw',
        actionLabel: 'Withdraw',
        label: 'On the wishlist',
        note: '',
        sentence: 'On the list. The server is looking for the missing tracks.',
        tick: true,
    });
    // Somebody else's ask on the same album: where it stands, nothing to withdraw.
    assert.deepEqual(gapShown(GAP, [gapRow('wanted', { mine: false })], ASKS_ON), {
        action: null,
        actionLabel: null,
        label: 'On the wishlist',
        note: '',
        sentence: 'On the list. The server is looking for the missing tracks.',
        tick: true,
    });
});

test('declined_shows_the_declined_line_and_the_note', () => {
    assert.deepEqual(gapShown(GAP, [gapRow('declined', { note: 'Owned on CD' })], ASKS_ON), {
        action: 'withdraw',
        actionLabel: 'Withdraw',
        label: 'Declined',
        note: 'Owned on CD',
        sentence: null,
        tick: false,
    });
});

test('no_ask_where_lbbot_cannot_take_one', () => {
    // An lb-bot before this round: its gap answer carries no rgid, and a gaps add would be an album.
    assert.equal(gapAskControl({ rgid: '' }, [], ASKS_ON), null);
    // A server that does not get albums: no new ask; an ask already made still says where it stands.
    const off = { ...ASKS_ON, downloadsOn: false };
    assert.equal(gapAskControl(GAP, [], off), null);
    assert.equal(gapShown(GAP, [gapRow('asked')], off).label, 'Asked');
});

test('a_refused_ask_no_gaps_rereads_the_box_any_other_says_lbbots_sentence', () => {
    assert.equal(gapAskRefused('no_gaps'), 'reread');
    assert.equal(gapAskRefused('asks_limit'), 'say');
    assert.equal(gapAskRefused(undefined), 'say');
});

// Gaps and clips (D3, the owner 2026-11-17): "Only an admin of this server can get albums." leaves
// the not-owned album page; "Ask for this album" already says an admin decides once asked. The line
// under the buttons is where this person's ask stands, or, on a server with downloads off, that the
// server is not set up to get albums; for a non-admin who has not asked it is nothing.
test('the_only_an_admin_sentence_is_gone_from_the_not_owned_page', () => {
    assert.equal(albumPageLine(null, 'adminOnly'), '');
    assert.equal(
        words(albumPageLine(null, 'wishlistOnly')),
        "This server isn't set up to get albums.",
    );
    assert.equal(albumPageLine(null, 'sources'), '');
    assert.equal(albumPageLine(null, 'none'), '');
    assert.equal(
        words(albumPageLine('naviConnect.asks.asked', 'adminOnly')),
        'Asked. An admin of this server decides.',
    );
    // The string itself is gone: nothing else used it.
    const asks = (en.naviConnect as Record<string, Record<string, unknown>>).asks;
    assert.equal(asks.adminOnly, undefined);
    assert.ok(
        !JSON.stringify(en).includes('Only an admin of this server can get albums'),
        'the sentence is nowhere in en.json',
    );
});

// Fix round 1, Ruling 3 (b): an older hub strips `kind` from the add, and lb-bot would take the ask for
// the whole album. The ask is offered only where the hub says it passes `kind` (welcome.features
// `wishlistKind`); an ask already made still says where it stands.
test('no_ask_where_the_hub_would_drop_its_kind', () => {
    assert.equal(HUB_WISHLIST_KIND, 'wishlistKind');
    const oldHub = { ...ASKS_ON, kindOk: false };
    assert.equal(gapAskControl(GAP, [], oldHub), null);
    assert.equal(
        gapAskControl(GAP, undefined, { asksNeedApproval: true, downloadsOn: true }),
        null,
    );
    assert.equal(gapShown(GAP, [gapRow('asked')], oldHub).label, 'Asked');
});

// Fix round 1, Ruling 3 (c): lb-bot answers an album add for an rgid it holds as incomplete with 409
// `owned_in_part`; the box takes it as it takes `no_gaps`, and re-reads.
test('owned_in_part_rereads_the_box_like_no_gaps', () => {
    assert.equal(gapAskRefused('owned_in_part'), 'reread');
    assert.equal(gapAskRefused('no_gaps'), 'reread');
    assert.equal(gapAskRefused('not_yours'), 'say');
    // Finding 6: what is said when the re-read still shows gaps (the asks lane's sentence).
    assert.equal(
        words('naviConnect.asks.writeTryAgain'),
        "Couldn't change the wishlist just now. Try again.",
    );
});

// Fix round 1, finding 9: the not-owned page's line is `albumPageLine`'s, and names no admin-only key.
test('the_not_owned_page_draws_its_line_from_albumPageLine', () => {
    const route = readFileSync(
        new URL('../lbbot/routes/lbbot-external-album-route.tsx', import.meta.url),
        'utf8',
    );
    assert.match(route, /albumPageLine\(control\.sentence, offer\)/);
    assert.ok(!route.includes('asks.adminOnly'));
    assert.ok(!/offer === 'adminOnly'/.test(route), 'the route decides no line of its own');
});

// Follow an artist (I-007), Task D3: a row the follows watcher made says why it is there.
test('a_row_a_follow_added_says_whose_follow_it_was (Ruling 16)', () => {
    // The adder, a non-admin: lb-bot names nobody in their answer.
    assert.equal(
        wishlistControl({ ...ROW, mine: true, viaFollow: true }, { ...ASKER, me: 'bob' })
            .followLine,
        'Added by itself: you follow this artist.',
    );
    // An admin asker who is not the adder: mine, yet bob's follow.
    const bobs = { ...ROW, addedBy: 'bob', mine: true, viaFollow: true };
    assert.equal(
        wishlistControl(bobs, { ...ADMIN, me: 'alice' }).followLine,
        'Added by itself for bob.',
    );
    assert.equal(
        wishlistControl(bobs, { ...ADMIN, me: 'bob' }).followLine,
        'Added by itself: you follow this artist.',
    );
    // A non-admin asker: viaFollow false from lb-bot, nothing.
    assert.equal(
        wishlistControl({ ...ROW, mine: true, viaFollow: false }, { ...ASKER, me: 'carol' })
            .followLine,
        null,
    );
    assert.equal(wishlistControl(ROW, ADMIN).followLine, null);
    assert.equal(wishlistControl(undefined, ADMIN).followLine, null);
});

test('both_wishlist_surfaces_pass_the_signed_in_user (grep-only)', () => {
    const page = readFileSync(
        new URL('../lbbot/routes/lbbot-external-album-route.tsx', import.meta.url),
        'utf8',
    );
    assert.match(page, /me: account/);
    const list = readFileSync(
        new URL('../lbbot/components/wishlist-list.tsx', import.meta.url),
        'utf8',
    );
    assert.match(list, /followWishlistLine\(entry, account\)/);
});

test('the_album_page_draws_the_follow_line (grep-only)', () => {
    const page = readFileSync(
        new URL('../lbbot/routes/lbbot-external-album-route.tsx', import.meta.url),
        'utf8',
    );
    assert.match(page, /control\.followLine/);
});
