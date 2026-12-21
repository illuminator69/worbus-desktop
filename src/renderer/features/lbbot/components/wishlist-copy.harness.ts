import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
    activityPageCopy,
    askLine,
    declineStands,
    failedRowWishlistExplain,
    othersAsking,
    placeRows,
    refusalToasts,
    rememberRows,
    rowActions,
    rowNotice,
    sectionRows,
    showAskedHeading,
    wishlistAfterWrite,
    wishlistAsRead,
    wishlistChangedReads,
    wishlistEmptyLine,
    wishlistQueryKey,
    wishlistRowLabel,
    wishlistRowLines,
    wishlistSections,
} from './wishlist-copy.ts';

/**
 * Worbus P1, lane F (F3):  node --test src/renderer/features/lbbot/components/wishlist-copy.harness.ts
 *
 * What the Wishlist page says per row and when empty, in both modes. The picker answers en.json
 * keys; this resolves them against en.json itself (i18next's `_one` / `_other` plural and
 * `{{name}}` interpolation), so the words checked are the words shown. While downloading is off
 * nothing says it searches (Worbus for Android's sentence, lane N ruling 1); while on (or unknown, an older
 * peer) the copy is today's, byte for byte.
 */

const en = JSON.parse(
    readFileSync(new URL('../../../../i18n/locales/en.json', import.meta.url), 'utf8'),
) as Record<string, unknown>;

const lookup = (path: string): string => {
    let node: unknown = en;
    for (const part of path.split('.')) node = (node as Record<string, unknown>)?.[part];
    assert.equal(typeof node, 'string', `en.json has no string at ${path}`);
    return node as string;
};

const resolve = (line: { key: string; values?: Record<string, number> }): string => {
    const count = line.values?.count;
    const key = count === undefined ? line.key : `${line.key}_${count === 1 ? 'one' : 'other'}`;
    return lookup(key).replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
        String(line.values?.[name] ?? ''),
    );
};

const BANNED = ['download', 'source', 'soulseek', 'peer', 'looking', 'searches', 'looked', 'tried'];

test('wishlist_copy_off_has_no_searching_words', () => {
    const texts: string[] = [];
    for (const attempts of [0, 1, 7]) {
        const lines = wishlistRowLines(false, { attempts, lastReason: 'No peer had it.' });
        texts.push(resolve(lines.status));
        // No attempts and no reason while off: lb-bot is not looking.
        assert.equal(lines.reason, null);
    }
    for (const hours of [0, 1, 6]) texts.push(resolve(wishlistEmptyLine(false, hours)));
    assert.equal(texts[0], 'Saved for when your server can get albums');
    assert.equal(texts[3], 'Nothing on the wishlist. Add a missing album to keep it here.');
    for (const text of texts) {
        for (const word of BANNED) {
            assert.ok(!text.toLowerCase().includes(word), `"${text}" says "${word}"`);
        }
    }
});

test('wishlist_copy_on_unchanged', () => {
    const row = (attempts: number, lastReason = '') =>
        wishlistRowLines(true, { attempts, lastReason });
    assert.equal(resolve(row(0).status), 'Waiting for the first re-search');
    assert.equal(resolve(row(1).status), 'Still looking - 1 search so far');
    assert.equal(resolve(row(4).status), 'Still looking - 4 searches so far');
    assert.equal(row(4, 'No peer had it.').reason, 'No peer had it.');
    assert.equal(row(4).reason, null);
    assert.equal(
        resolve(wishlistEmptyLine(true, 6)),
        'Nothing on the wishlist. When a download fails because nobody is sharing an album, you can put it here and lb-bot will keep looking every 6 hours.',
    );
    assert.equal(
        resolve(wishlistEmptyLine(true, 0)),
        'Nothing on the wishlist. When a download fails because nobody is sharing an album, you can put it here and lb-bot will keep looking periodically.',
    );
});

// Worbus P1 (review 5): the Downloads page while downloading is off is Activity (the sidebar's
// name for it), and its empty line says none of the searching words. On, it is today's page.

test('activity_copy_off_has_no_searching_words', () => {
    const off = activityPageCopy(false);
    const texts = [resolve(off.title), resolve(off.empty)];
    assert.equal(texts[0], 'Activity');
    assert.equal(texts[1], 'Nothing here yet.');
    for (const text of texts) {
        for (const word of BANNED) {
            assert.ok(!text.toLowerCase().includes(word), `"${text}" says "${word}"`);
        }
    }
});

test('activity_copy_on_unchanged', () => {
    const on = activityPageCopy(true);
    assert.equal(resolve(on.title), 'Downloads');
    assert.equal(
        resolve(on.empty),
        'Nothing yet. Albums you ask lb-bot to fetch show up here while they download, and stay until you dismiss them.',
    );
});

// F7 walk: a failed row that offers the wishlist explains it. While on, lb-bot keeps looking for a
// wishlisted album; while off it only keeps it, and the sentence must not promise a search.

test('failed_row_wishlist_explain_off_has_no_searching_words', () => {
    const text = failedRowWishlistExplain(false);
    assert.equal(text, 'Add it to the wishlist to keep it for when your server can get albums.');
    for (const word of BANNED) {
        assert.ok(!text.toLowerCase().includes(word), `"${text}" says "${word}"`);
    }
});

test('failed_row_wishlist_explain_on_unchanged', () => {
    assert.equal(
        failedRowWishlistExplain(true),
        'Nobody had it this time. The swarm changes — add it to the wishlist and lb-bot will keep looking every few hours.',
    );
});

// Non-admin asks (2026-11-15), Task D3: the Wishlist page's sections, a row's buttons and its state
// line, by the same rules as lb-bot's own page (`web/src/lib/wishlist.js`, lane S), with the same
// rows. Names are in an admin's answer only; a row with no `state` is from an lb-bot before asks.

const NOW = 1_800_000_000;
const DAY = 86400;

type Row = {
    askers?: { askedAt: number; user: string }[];
    decidedAt?: number;
    decidedBy?: string;
    mine: boolean;
    note?: string;
    rgid: string;
    state: string;
    title?: string;
};

const ADMIN: Row[] = [
    { askers: [], mine: true, rgid: 'w1', state: 'wanted' },
    {
        askers: [
            { askedAt: NOW - 3 * DAY, user: 'bob' },
            { askedAt: NOW - DAY, user: 'carol' },
            { askedAt: NOW - 60, user: 'dan' },
        ],
        mine: false,
        rgid: 'a1',
        state: 'asked',
    },
    {
        askers: [{ askedAt: NOW - 5 * DAY, user: 'bob' }],
        decidedAt: NOW - 2 * DAY,
        decidedBy: 'ann',
        mine: false,
        note: 'Already on vinyl',
        rgid: 'd1',
        state: 'declined',
    },
    { askers: [{ askedAt: NOW - 7200, user: 'eve' }], mine: false, rgid: 'a2', state: 'asked' },
    // An older lb-bot, as main reads it: `wanted`, not `mine`.
    { mine: false, rgid: 'o1', state: 'wanted' },
];
const BOB: Row[] = [
    { mine: false, rgid: 'w1', state: 'wanted' },
    { mine: true, rgid: 'a1', state: 'asked' },
    { mine: true, rgid: 'w2', state: 'wanted' },
    { mine: true, note: 'Already on vinyl', rgid: 'd1', state: 'declined' },
];
const ids = (rows: Row[]) => rows.map((r) => r.rgid);

/** A state line as the page shows it: `ago` stands for the app's own "3 days ago". */
const said = (line: ReturnType<typeof askLine>): string => {
    if (!line) return '';
    const count = line.values?.count;
    const key = count === undefined ? line.key : `${line.key}_${count === 1 ? 'one' : 'other'}`;
    const values: Record<string, number | string> = { ...line.values, ago: `ago(${line.at})` };
    return lookup(key).replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(values[name] ?? ''));
};
const iso = (name: string) => `\u2068${name}\u2069`;

test('an_admin_sees_the_asks_first_the_list_then_the_declined', () => {
    const s = wishlistSections(ADMIN, true);
    assert.deepEqual(ids(s.asked), ['a1', 'a2']);
    assert.deepEqual(ids(s.list), ['w1', 'o1'], 'a row with no state is a wanted one');
    assert.deepEqual(ids(s.declined), ['d1']);
});

test('a_non_admin_sees_their_own_rows_first_and_no_admin_sections', () => {
    const s = wishlistSections(BOB, false);
    assert.deepEqual(ids(s.list), ['a1', 'w2', 'd1', 'w1']);
    assert.deepEqual(s.asked, []);
    assert.deepEqual(s.declined, []);
    for (const admin of [true, false]) {
        assert.deepEqual(wishlistSections([], admin), { asked: [], declined: [], list: [] });
    }
});

test('an_admins_buttons', () => {
    const [w1, a1, d1, , o1] = ADMIN;
    assert.deepEqual(rowActions(a1, true, true), ['approve', 'decline', 'find', 'remove']);
    assert.deepEqual(rowActions(a1, true, false), ['approve', 'decline', 'remove']);
    assert.deepEqual(rowActions(d1, true, true), ['approve', 'remove']);
    assert.deepEqual(rowActions(w1, true, true), ['find', 'remove']);
    assert.deepEqual(rowActions(w1, true, false), ['remove']);
    assert.deepEqual(rowActions(o1, true, false), ['remove']);
    assert.deepEqual(rowActions(o1, true, true), ['find', 'remove']);
    // A hub that does not proxy the decision: no Approve or Decline (PROTOCOL §15).
    assert.deepEqual(rowActions(a1, true, true, false), ['find', 'remove']);
    assert.deepEqual(rowActions(d1, true, true, false), ['remove']);
});

// The decline note is typed in the row: an ask decided elsewhere meanwhile closes it.
test('a_note_field_stands_only_while_its_ask_can_be_declined', () => {
    const [w1, a1, d1] = ADMIN;
    const buttons = (row: (typeof ADMIN)[number]) => rowActions(row, true, true);
    assert.equal(declineStands(a1.rgid, ADMIN, buttons), true);
    // Another admin approved it, or declined it.
    assert.equal(declineStands(a1.rgid, [w1, { ...a1, state: 'wanted' }, d1], buttons), false);
    assert.equal(declineStands(a1.rgid, [w1, { ...a1, state: 'declined' }, d1], buttons), false);
    // Withdrawn: the row is gone from the read, and is drawn as last seen.
    assert.equal(declineStands(a1.rgid, [w1, d1], buttons), false);
    // This user is no admin any more.
    assert.equal(
        declineStands(a1.rgid, ADMIN, (row) => rowActions(row, false, true)),
        false,
    );
});

test('a_non_admin_withdraws_their_own_and_nothing_else', () => {
    const [w1, a1, w2, d1] = BOB;
    for (const mine of [a1, w2, d1]) assert.deepEqual(rowActions(mine, false, false), ['withdraw']);
    assert.deepEqual(rowActions(w1, false, false), []);
    assert.deepEqual(rowActions({ mine: false, rgid: 'o1', state: 'wanted' }, false, false), []);
    assert.deepEqual(rowActions(a1, false, true), ['withdraw']);
});

test('an_admins_line_names_who_asked_and_since_when', () => {
    const [w1, a1, d1, a2, o1] = ADMIN;
    assert.equal(
        said(askLine(a1, true, true)),
        `Asked by ${iso('bob')} and 2 others, ago(${NOW - 3 * DAY})`,
    );
    assert.equal(said(askLine(a2, true, true)), `Asked by ${iso('eve')}, ago(${NOW - 7200})`);
    const two = { ...a1, askers: a1.askers!.slice(0, 2) };
    assert.equal(
        said(askLine(two, true, true)),
        `Asked by ${iso('bob')} and 1 other, ago(${NOW - 3 * DAY})`,
    );
    assert.equal(said(askLine(d1, true, true)), `Declined by ${iso('ann')}, ago(${NOW - 2 * DAY})`);
    assert.equal(askLine(w1, true, true), null);
    assert.equal(askLine(o1, true, true), null);
    assert.equal(
        said(askLine({ askers: [], mine: false, rgid: 'x', state: 'asked' }, true, true)),
        'Asked',
    );
    assert.equal(
        said(
            askLine(
                { decidedAt: 0, decidedBy: '', mine: false, rgid: 'x', state: 'declined' },
                true,
                true,
            ),
        ),
        'Declined',
    );
    assert.equal(
        said(
            askLine(
                { decidedAt: 0, decidedBy: 'ann', mine: false, rgid: 'x', state: 'declined' },
                true,
                true,
            ),
        ),
        `Declined by ${iso('ann')}`,
    );
});

test('a_non_admins_line_is_the_contracts_sentence_for_their_own_row', () => {
    const [w1, a1, w2, d1] = BOB;
    assert.equal(said(askLine(a1, false, true)), 'Asked. An admin of this server decides.');
    assert.equal(said(askLine(w2, false, true)), 'On the list. The server is looking for it.');
    assert.equal(said(askLine(d1, false, true)), 'Declined');
    assert.equal(askLine(w1, false, true), null, 'not theirs: nothing to say');
    // Downloading off: a wanted row is not "looking"; the row's own line says it is kept.
    assert.equal(askLine(w2, false, false), null);
    assert.equal(said(askLine(a1, false, false)), 'Asked. An admin of this server decides.');
});

test('the_sections_are_fixed_when_the_page_loads_and_nothing_shown_moves', () => {
    const first = placeRows(null, wishlistSections(ADMIN, true));
    assert.deepEqual(first, { asked: ['a1', 'a2'], declined: ['d1'], list: ['w1', 'o1'] });
    // a1 approved (now wanted), a3 asked by someone on another device, w1 removed elsewhere.
    const later = ADMIN.filter((r) => r.rgid !== 'w1').map((r) =>
        r.rgid === 'a1' ? { ...r, state: 'wanted' } : r,
    );
    later.unshift({
        askers: [{ askedAt: NOW, user: 'fay' }],
        mine: false,
        rgid: 'a3',
        state: 'asked',
    });
    const again = placeRows(first, wishlistSections(later, true));
    // Ruling 18: a1 keeps its place among the asks; the new ask goes to the END of its section,
    // so nothing under the pointer moves.
    assert.deepEqual(again, { asked: ['a1', 'a2', 'a3'], declined: ['d1'], list: ['w1', 'o1'] });
    const byId = new Map(later.map((r) => [r.rgid, r]));
    const seen = rememberRows(rememberRows({}, ADMIN), later);
    assert.deepEqual(
        sectionRows(again.asked, byId, {}, seen).map((r) =>
            r.kind === 'gone' ? r : [r.kind, r.entry.rgid, r.entry.state],
        ),
        [
            ['row', 'a1', 'wanted'],
            ['row', 'a2', 'asked'],
            ['row', 'a3', 'asked'],
        ],
    );
    // A row this page removed stays as a line saying so; one removed elsewhere stays in place as it
    // was last read, dimmed and without actions (`stale`), until the next visit.
    assert.deepEqual(
        sectionRows(again.list, byId, { w1: { how: 'removed', title: 'Wanted' } }, seen).map((r) =>
            r.kind === 'gone' ? [r.kind, r.rgid, r.how, r.title] : [r.kind, r.entry.rgid],
        ),
        [
            ['gone', 'w1', 'removed', 'Wanted'],
            ['row', 'o1'],
        ],
    );
    assert.deepEqual(
        sectionRows(['w1'], byId, {}, seen).map((r) =>
            r.kind === 'gone' ? r.kind : [r.kind, r.entry.rgid, r.entry.state],
        ),
        [['stale', 'w1', 'wanted']],
    );
    // Never read at all: nothing to draw.
    assert.deepEqual(sectionRows(['zz'], byId, {}, seen), []);
    // A withdrawal that leaves the row (a wanted row someone else wants too): the row, not "gone".
    assert.deepEqual(
        sectionRows(['o1'], byId, { o1: { how: 'withdrawn', title: '' } }, seen).map((r) => r.kind),
        ['row'],
    );
});

// Fix round, finding 1: a refused write (409 asks_limit, 403 not_yours, a 503) leaves the cached
// list exactly as it was, so the album page's control still says "Ask for this album"; a
// successful write puts the caller's list after it in place, or leaves it to the re-read.
test('a_refused_write_never_changes_the_cached_list', () => {
    const previous = {
        asksNeedApproval: true,
        asksWaiting: 20,
        asksWaitingMax: 20,
        cooldownSeconds: 1,
        entries: [],
        intervalSeconds: 1,
    };
    const asked = [{ mine: true, rgid: 'rg-1', state: 'asked' }];
    for (const [status, code] of [
        [409, 'asks_limit'],
        [403, 'not_yours'],
        [503, 'wishlist_decide_failed'],
        [503, 'busy'],
        [0, ''],
    ] as const) {
        const refused = { code, data: { entries: asked }, error: 'no', ok: false, status };
        assert.equal(wishlistAfterWrite(previous, refused), previous, `${status} ${code}`);
    }
    const ok = { data: { entries: asked }, error: '', ok: true, status: 200 };
    assert.deepEqual(wishlistAfterWrite(previous, ok), { ...previous, entries: asked });
    // A success without the list (an older lb-bot): unchanged until the re-read.
    const bare = { data: { entries: null }, error: '', ok: true, status: 200 };
    assert.equal(wishlistAfterWrite(previous, bare), previous);
    assert.equal(
        wishlistAfterWrite(previous, { data: null, error: '', ok: true, status: 200 }),
        previous,
    );
    // Nothing read yet: nothing to put the answer into.
    assert.equal(wishlistAfterWrite(undefined, ok), undefined);
    // The hook writes the cache through this function only.
    const hooks = readFileSync(new URL('../hooks/use-lbbot.ts', import.meta.url), 'utf8');
    const writes = hooks.match(/setQueryData<LbBotWishlist>\([^;]*;/gs) ?? [];
    assert.equal(writes.length, 1, 'one wishlist cache write');
    assert.match(writes[0], /wishlistAfterWrite\(previous, result\)/);
});

// Fix round, Ruling 16: with lb-bot's approval switched off it sweeps waiting asks as wanted, so
// an `asked` row reads as `wanted` everywhere: no "An admin decides", no Approve or Decline.
test('with_approval_off_a_waiting_ask_reads_as_wanted', () => {
    const answer = {
        asksNeedApproval: false,
        asksWaiting: 1,
        asksWaitingMax: 20,
        cooldownSeconds: 1,
        entries: [
            { ...BOB[1], legacy: false },
            { ...BOB[3], legacy: false },
        ],
        intervalSeconds: 1,
    };
    const read = wishlistAsRead(answer);
    assert.deepEqual(
        read.entries.map((e) => [e.rgid, e.state]),
        [
            ['a1', 'wanted'],
            ['d1', 'declined'],
        ],
    );
    assert.equal(
        said(askLine(read.entries[0], false, true)),
        'On the list. The server is looking for it.',
    );
    assert.deepEqual(rowActions(read.entries[0], true, true), ['find', 'remove']);
    assert.deepEqual(ids(wishlistSections(read.entries, true).asked), []);
    // On: as lb-bot answered, the same object (nothing re-rendered for nothing).
    const on = { ...answer, asksNeedApproval: true };
    assert.equal(wishlistAsRead(on), on);
    assert.equal(wishlistAsRead({ ...answer, entries: [] }).entries.length, 0);
    // Every reader of the wishlist gets it so: the read selects through it.
    const hooks = readFileSync(new URL('../hooks/use-lbbot.ts', import.meta.url), 'utf8');
    const hook = hooks.slice(hooks.indexOf('export const useLbBotWishlist ='));
    assert.match(hook.slice(0, hook.indexOf('\n};')), /select: wishlistAsRead,/);
});

// Fix round, finding 4: the read is keyed by role and account, so an answer read as an admin (with
// names) is never the one shown after a demotion or another account's sign-in on this device.
test('the_wishlist_read_is_keyed_by_role_and_account', () => {
    assert.deepEqual(wishlistQueryKey(true, 'ann'), ['lbbot', 'wishlist', 'admin', 'ann']);
    assert.deepEqual(wishlistQueryKey(false, 'ann'), ['lbbot', 'wishlist', 'user', 'ann']);
    assert.notDeepEqual(wishlistQueryKey(false, 'bob'), wishlistQueryKey(false, 'ann'));
    const hooks = readFileSync(new URL('../hooks/use-lbbot.ts', import.meta.url), 'utf8');
    const body = (name: string) => {
        const from = hooks.slice(hooks.indexOf(`const ${name} =`));
        return from.slice(0, from.indexOf('\n};'));
    };
    assert.match(body('useWishlistQueryKey'), /wishlistQueryKey\(admin, account\)/);
    assert.match(body('useWishlistQueryKey'), /state\.user\?\.name/);
    // The read and the writes' cache step use that key.
    assert.match(
        body('useLbBotWishlist'),
        /const key = useWishlistQueryKey\(\);[\s\S]*queryKey: key,/,
    );
    assert.match(
        body('useWishlistActions'),
        /const key = useWishlistQueryKey\(\);[\s\S]*setQueryData<LbBotWishlist>\(key,/,
    );
    // Every wishlist cache key goes through it, but the prefix invalidations (which match each role's).
    for (const line of hooks.split('\n').filter((l) => l.includes("'lbbot', 'wishlist'"))) {
        assert.match(line, /invalidateQueries\(\{ queryKey: \['lbbot', 'wishlist'\] \}\)/, line);
    }
});

// Fix round, Ruling 17: an lb-bot before asks (rows with no `state`): today's page - Remove for
// everyone, no ask copy.
test('an_old_lbbots_rows_keep_todays_buttons_and_no_ask_copy', () => {
    const old = { legacy: true, mine: false, rgid: 'o1', state: 'wanted' };
    assert.deepEqual(rowActions(old, false, false), ['remove']);
    assert.deepEqual(rowActions(old, true, true), ['find', 'remove']);
    assert.deepEqual(rowActions(old, true, false), ['remove']);
    assert.equal(askLine(old, false, true), null);
    assert.equal(askLine(old, true, true), null);
});

// Fix round, note 8: names are an admin's. A non-admin's row that carries names anyway (it never
// should; lb-bot decides) is read without them.
test('a_non_admins_line_names_nobody_whatever_the_row_carries', () => {
    const named = {
        askers: [{ askedAt: NOW - DAY, user: 'bob' }],
        decidedAt: NOW,
        decidedBy: 'ann',
        mine: true,
        rgid: 'x',
    };
    for (const state of ['asked', 'declined', 'wanted']) {
        const text = said(askLine({ ...named, state }, false, true));
        assert.ok(!text.includes('bob') && !text.includes('ann'), `${state}: "${text}"`);
    }
    assert.equal(
        said(askLine({ ...named, state: 'asked' }, false, true)),
        'Asked. An admin of this server decides.',
    );
    assert.equal(said(askLine({ ...named, state: 'declined' }, false, true)), 'Declined');
});

// Gaps and clips (D2): a "gaps" ask (a non-admin asked for an owned album's missing tracks) is
// listed as the album, with the label "Missing tracks" where the row's state words go: in the
// list, and in an admin's "Asked for" section too.
test('a_gaps_row_says_missing_tracks_in_every_section', () => {
    const gaps = {
        askers: [{ askedAt: 1, user: 'bob' }],
        kind: 'gaps',
        mine: false,
        rgid: 'g',
        state: 'asked',
    };
    const album = { ...gaps, kind: 'album', rgid: 'a' };
    const admin = wishlistSections([gaps, album, { ...gaps, rgid: 'w', state: 'wanted' }], true);
    assert.deepEqual(
        admin.asked.map((r) => [r.rgid, wishlistRowLabel(r) && lookup(wishlistRowLabel(r)!.key)]),
        [
            ['g', 'Missing tracks'],
            ['a', null],
        ],
    );
    assert.equal(lookup(wishlistRowLabel(admin.list[0])!.key), 'Missing tracks');
    // A non-admin's own list.
    const own = wishlistSections([{ ...gaps, mine: true }], false);
    assert.equal(lookup(wishlistRowLabel(own.list[0])!.key), 'Missing tracks');
    // An album row, and a row from an lb-bot before kinds (no `kind`): as today, no label.
    assert.equal(wishlistRowLabel({ kind: 'album' }), null);
    assert.equal(wishlistRowLabel({}), null);
});

// Fix round 1, finding 5: lb-bot's `wishlistChanged` re-reads the wishlist and the gaps box's gap, so a
// gaps ask that left because its gaps were filled never leaves a stale "Ask to fill the gaps".
test('a_wishlist_notice_rereads_the_gaps_too', () => {
    assert.deepEqual(wishlistChangedReads(), [
        ['lbbot', 'wishlist'],
        ['lbbot', 'gap'],
    ]);
});

// Fix round 1, finding 9: a refusal is toasted unless its caller has handled it (the gaps box's
// `no_gaps` / `owned_in_part`); a success is never toasted.
test('a_handled_refusal_shows_no_toast', () => {
    assert.equal(refusalToasts(false, false), true);
    assert.equal(refusalToasts(false, true), false);
    assert.equal(refusalToasts(true, false), false);
    assert.equal(refusalToasts(true, true), false);
});

// Residual (Ruling 6, re-review R6): the wishlist actions' `settle` says a refusal through
// `refusalToasts`, so an inline condition cannot bring back a toast for a handled refusal.
test('settle_toasts_only_through_refusalToasts', () => {
    const hooks = readFileSync(new URL('../hooks/use-lbbot.ts', import.meta.url), 'utf8');
    const start = hooks.indexOf(
        'const settle = useCallback(',
        hooks.indexOf('export const useWishlistActions'),
    );
    assert.ok(start > 0, 'settle is defined');
    const body = hooks.slice(start, hooks.indexOf('\n    );\n', start));
    assert.match(body, /if \(refusalToasts\(result\.ok, handled\)\) \{\s*toast\.error\(/);
    assert.equal(body.split('toast.').length - 1, 1, 'settle has no other toast');
});

// Ruling 8 (2026-11-17): a "gaps" row offers no Find sources - it opens a search for the whole album.
// That holds in the list and in an admin's Asked for; Approve, Decline, Remove and the asker's
// Withdraw stay. lb-bot's own page hides it the same way.
test('a_gaps_row_offers_no_find_sources', () => {
    const gaps = { kind: 'gaps', mine: false, rgid: 'g', state: 'asked' };
    assert.deepEqual(rowActions(gaps, true, true), ['approve', 'decline', 'remove']);
    assert.deepEqual(rowActions({ ...gaps, state: 'wanted' }, true, true), ['remove']);
    assert.deepEqual(rowActions({ ...gaps, state: 'declined' }, true, true), ['approve', 'remove']);
    assert.deepEqual(rowActions({ ...gaps, mine: true }, false, false), ['withdraw']);
    // An album row keeps it.
    assert.deepEqual(rowActions({ ...gaps, kind: 'album' }, true, true), [
        'approve',
        'decline',
        'find',
        'remove',
    ]);
});

// B-521, B-522: a row's state is said in words, not only by dimming or by losing a button.
test('a_stale_row_and_a_withdrawn_row_say_so_on_the_row', () => {
    const entry = { rgid: 'w1', state: 'wanted' };
    assert.equal(rowNotice({ entry, kind: 'stale' }, {}), 'naviConnect.asks.goneElsewhere');
    // withdrew here, the row stays because someone else still wants it
    assert.equal(
        rowNotice({ entry, kind: 'row' }, { w1: { how: 'withdrawn', title: 'W' } }),
        'naviConnect.asks.goneWithdrawn',
    );
    assert.equal(rowNotice({ entry, kind: 'row' }, {}), null);
    // a removal that left the row (read again before the answer) does not claim a withdrawal
    assert.equal(rowNotice({ entry, kind: 'row' }, { w1: { how: 'removed', title: 'W' } }), null);
});

test('the_goneElsewhere_words_exist', () => {
    const en = JSON.parse(readFileSync('src/i18n/locales/en.json', 'utf8'));
    assert.equal(en.naviConnect.asks.goneElsewhere, 'No longer on the list');
});

// B-520: with approval switched off the "Asked for" heading leaves, the rows stay where they are.
test('asked_heading_follows_the_approval_switch', () => {
    assert.equal(showAskedHeading(2, true), true);
    assert.equal(showAskedHeading(2, false), false);
    assert.equal(showAskedHeading(0, true), false);
    // an answer that does not say (older lb-bot) keeps the heading as before
    assert.equal(showAskedHeading(2, undefined), true);
});

// B-507: an admin removing an album other people asked for is asked first, with their number.
test('others_asking_counts_people_other_than_the_admin', () => {
    const at = 1;
    assert.equal(othersAsking([], 'root'), 0);
    // the admin's own ask only: no confirm
    assert.equal(othersAsking([{ askedAt: at, user: 'root' }], 'root'), 0);
    assert.equal(
        othersAsking([{ askedAt: at, user: 'Root' }], 'root'),
        0,
        'names compare without case',
    );
    assert.equal(
        othersAsking(
            [
                { askedAt: at, user: 'root' },
                { askedAt: at, user: 'bob' },
                { askedAt: at, user: 'carol' },
            ],
            'root',
        ),
        2,
    );
    // the same person twice is one person
    assert.equal(
        othersAsking(
            [
                { askedAt: at, user: 'bob' },
                { askedAt: at, user: 'bob' },
            ],
            'root',
        ),
        1,
    );
    // who the admin is not known: every asker counts, which errs toward asking first
    assert.equal(othersAsking([{ askedAt: at, user: 'root' }], ''), 1);
    // an lb-bot that does not name askers gives none
    assert.equal(othersAsking(undefined, 'root'), 0);
});

test('the_remove_confirm_words_exist', () => {
    const en = JSON.parse(readFileSync('src/i18n/locales/en.json', 'utf8'));
    assert.equal(
        en.naviConnect.asks.removeConfirm_one,
        "Remove {{title}}? This also removes {{count}} other person's ask.",
    );
    assert.equal(
        en.naviConnect.asks.removeConfirm_other,
        "Remove {{title}}? This also removes {{count}} other people's asks.",
    );
});
