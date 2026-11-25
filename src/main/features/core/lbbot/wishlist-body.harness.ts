import assert from 'node:assert/strict';
import test from 'node:test';

import { wishlistBody, wishlistEntry, wishlistWrite } from './wishlist-body.ts';

/**
 * Non-admin asks (2026-11-15), Task D1:
 *   node --test src/main/features/core/lbbot/wishlist-body.harness.ts
 *
 * `GET /lb/wishlist`'s answer as main hands it to the renderer. A row gains `state`, `mine`,
 * `askedAt`, `note` and, in an admin's answer only, `addedBy`, `askers`, `decidedBy`, `decidedAt`;
 * the envelope gains `asksNeedApproval`, `asksWaitingMax`, `asksWaiting`. An lb-bot from before
 * asks sends none of them: its rows read `wanted`, not `mine`, and its envelope reads approval
 * off (a non-admin's add there is a plain add, and the app keeps today's words).
 */

const OLD_ROW = {
    addedAt: 1_700_000_000,
    artist: 'Feist',
    attempts: 2,
    lastReason: 'No peer had it.',
    lastTriedAt: 1_700_000_500,
    rgid: 'rg-old',
    title: 'Metals',
};

test('an_old_lbbot_row_reads_wanted_and_not_mine', () => {
    assert.deepEqual(wishlistEntry(OLD_ROW), [
        {
            addedAt: 1_700_000_000,
            addedBy: '',
            artist: 'Feist',
            askedAt: 0,
            askers: [],
            attempts: 2,
            decidedAt: 0,
            decidedBy: '',
            // An lb-bot before kinds (gaps and clips): every row is an album row.
            kind: 'album',
            lastReason: 'No peer had it.',
            lastTriedAt: 1_700_000_500,
            legacy: true,
            mine: false,
            note: '',
            rgid: 'rg-old',
            state: 'wanted',
            title: 'Metals',
            // An lb-bot before follows (I-007): no row was made by the follows watcher.
            viaFollow: false,
        },
    ]);
});

test('an_old_lbbot_envelope_reads_approval_off_and_no_asks', () => {
    const body = wishlistBody({
        cooldownSeconds: 43200,
        intervalSeconds: 21600,
        total: 1,
        wishlist: [OLD_ROW],
    });
    assert.equal(body.asksNeedApproval, false);
    assert.equal(body.asksWaitingMax, 20);
    assert.equal(body.asksWaiting, 0);
    assert.equal(body.cooldownSeconds, 43200);
    assert.equal(body.intervalSeconds, 21600);
    assert.equal(body.entries[0].state, 'wanted');
    assert.equal(body.entries[0].mine, false);
});

test('a_non_admin_body_carries_state_mine_and_the_note_without_names', () => {
    const body = wishlistBody({
        asksNeedApproval: true,
        asksWaiting: 1,
        asksWaitingMax: 20,
        cooldownSeconds: 43200,
        intervalSeconds: 21600,
        wishlist: [
            { ...OLD_ROW, askedAt: 1_700_000_100, mine: true, note: '', rgid: 'a', state: 'asked' },
            {
                ...OLD_ROW,
                askedAt: 1_700_000_200,
                mine: true,
                note: 'Already on vinyl',
                rgid: 'd',
                state: 'declined',
            },
            { ...OLD_ROW, askedAt: 0, mine: false, note: '', rgid: 'w', state: 'wanted' },
        ],
    });
    assert.equal(body.asksNeedApproval, true);
    assert.equal(body.asksWaiting, 1);
    assert.deepEqual(
        body.entries.map((e) => [e.rgid, e.state, e.mine, e.askedAt, e.note]),
        [
            ['a', 'asked', true, 1_700_000_100, ''],
            ['d', 'declined', true, 1_700_000_200, 'Already on vinyl'],
            ['w', 'wanted', false, 0, ''],
        ],
    );
    for (const e of body.entries) {
        assert.equal(e.addedBy, '');
        assert.deepEqual(e.askers, []);
        assert.equal(e.decidedBy, '');
    }
});

test('an_admin_body_keeps_the_askers_and_the_decision', () => {
    const [row] = wishlistEntry({
        ...OLD_ROW,
        addedBy: 'bob',
        askedAt: 0,
        askers: [
            { askedAt: 1_700_000_100, user: 'bob' },
            { askedAt: 1_700_000_300, user: 'carol' },
            // Not an asker: dropped, never a crash.
            { askedAt: 5 },
            'dan',
        ],
        decidedAt: 1_700_000_900,
        decidedBy: 'ann',
        mine: false,
        note: 'Already on vinyl',
        state: 'declined',
    });
    assert.equal(row.addedBy, 'bob');
    assert.deepEqual(row.askers, [
        { askedAt: 1_700_000_100, user: 'bob' },
        { askedAt: 1_700_000_300, user: 'carol' },
    ]);
    assert.equal(row.decidedBy, 'ann');
    assert.equal(row.decidedAt, 1_700_000_900);
    assert.equal(row.state, 'declined');
    assert.equal(row.note, 'Already on vinyl');
});

test('an_unknown_state_reads_wanted_and_a_row_without_rgid_is_dropped', () => {
    for (const state of ['maybe', '', 7, null, 'ASKED']) {
        assert.equal(wishlistEntry({ ...OLD_ROW, state })[0].state, 'wanted');
    }
    // `mine` is true only when lb-bot said true.
    assert.equal(wishlistEntry({ ...OLD_ROW, mine: 'yes' })[0].mine, false);
    assert.deepEqual(wishlistEntry({ ...OLD_ROW, rgid: '' }), []);
    assert.deepEqual(wishlistEntry(null), []);
    assert.deepEqual(wishlistEntry('rg-1'), []);
});

test('a_write_answer_carries_the_state_withdrawn_and_the_list_after_it', () => {
    // A non-admin's add while approval is on: the row is an ask, and the answer is the envelope.
    const add = wishlistWrite({
        added: true,
        asksNeedApproval: true,
        ok: true,
        rgid: 'a',
        state: 'asked',
        wishlist: [{ ...OLD_ROW, mine: true, rgid: 'a', state: 'asked' }],
    });
    assert.equal(add.added, true);
    assert.equal(add.state, 'asked');
    assert.deepEqual(
        add.entries?.map((e) => [e.rgid, e.state]),
        [['a', 'asked']],
    );
    // A withdrawal from a wanted row: the row stays.
    const remove = wishlistWrite({
        ok: true,
        removed: false,
        rgid: 'w',
        wishlist: [],
        withdrawn: true,
    });
    assert.equal(remove.withdrawn, true);
    assert.equal(remove.removed, false);
    assert.deepEqual(remove.entries, []);
    // A decision: `changed` and the row as the admin now reads it.
    const decide = wishlistWrite({
        changed: true,
        ok: true,
        row: { ...OLD_ROW, decidedBy: 'ann', rgid: 'a', state: 'wanted' },
        wishlist: [],
    });
    assert.equal(decide.changed, true);
    assert.equal(decide.row?.decidedBy, 'ann');
    assert.equal(decide.row?.state, 'wanted');
    // An lb-bot from before asks: `{ok}` alone. Nothing said, nothing claimed; re-read the list.
    assert.deepEqual(wishlistWrite({ ok: true }), {
        added: false,
        changed: false,
        entries: null,
        removed: false,
        row: null,
        state: 'wanted',
        withdrawn: false,
    });
    assert.equal(wishlistWrite(null).entries, null);
});

// Fix round (Ruling 17): a row with no `state` is from an lb-bot before asks, and says so, so the
// app keeps today's behaviour there (Remove for everyone, no ask copy). A row that carries a state,
// even one this app does not know, is from an lb-bot with asks.
test('a_row_says_whether_it_came_from_an_lbbot_before_asks', () => {
    assert.equal(wishlistEntry(OLD_ROW)[0].legacy, true);
    for (const state of ['wanted', 'asked', 'declined', 'maybe']) {
        assert.equal(wishlistEntry({ ...OLD_ROW, state })[0].legacy, false, state);
    }
});

// Gaps and clips (2026-11-17): a row says what it asks for. "gaps" is an owned album's missing
// tracks; absent (an lb-bot before kinds) or anything else is the whole album.
test('a_row_carries_its_kind_album_unless_lbbot_says_gaps', () => {
    const row = (kind: unknown) => wishlistEntry({ ...OLD_ROW, kind, state: 'asked' })[0].kind;
    assert.equal(row('gaps'), 'gaps');
    assert.equal(row('album'), 'album');
    assert.equal(row(undefined), 'album');
    assert.equal(row('tracks'), 'album');
    assert.equal(
        wishlistBody({ wishlist: [{ ...OLD_ROW, kind: 'gaps' }] }).entries[0].kind,
        'gaps',
    );
});

// Follow an artist (I-007): a row the follows watcher made for its `addedBy` says so.
test('a_row_keeps_viaFollow_only_when_lbbot_says_true', () => {
    assert.equal(wishlistEntry({ ...OLD_ROW, viaFollow: true })[0].viaFollow, true);
    assert.equal(wishlistEntry({ ...OLD_ROW, viaFollow: 'yes' })[0].viaFollow, false);
    assert.equal(wishlistEntry({ ...OLD_ROW, viaFollow: false })[0].viaFollow, false);
    assert.equal(wishlistEntry(OLD_ROW)[0].viaFollow, false);
});
