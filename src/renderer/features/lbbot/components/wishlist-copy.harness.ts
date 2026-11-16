import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
    activityPageCopy,
    askLine,
    failedRowWishlistExplain,
    placeRows,
    rowActions,
    sectionRows,
    wishlistEmptyLine,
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
    // a1 keeps its place among the asks; the new ask goes on top of its own section.
    assert.deepEqual(again, { asked: ['a3', 'a1', 'a2'], declined: ['d1'], list: ['w1', 'o1'] });
    // The rows shown: an acted-on row in its place with its new state; a row this page removed
    // stays as a line saying so; one removed elsewhere is not drawn.
    const byId = new Map(later.map((r) => [r.rgid, r]));
    assert.deepEqual(
        sectionRows(again.asked, byId, {}).map((r) =>
            r.kind === 'row' ? [r.entry.rgid, r.entry.state] : r,
        ),
        [
            ['a3', 'asked'],
            ['a1', 'wanted'],
            ['a2', 'asked'],
        ],
    );
    assert.deepEqual(
        sectionRows(again.list, byId, { w1: { how: 'removed', title: 'Wanted' } }).map((r) =>
            r.kind === 'row' ? r.entry.rgid : [r.kind, r.rgid, r.how, r.title],
        ),
        [['gone', 'w1', 'removed', 'Wanted'], 'o1'],
    );
    assert.deepEqual(sectionRows(['w1'], byId, {}), []);
    // A withdrawal that leaves the row (a wanted row someone else wants too): the row, not "gone".
    assert.deepEqual(
        sectionRows(['o1'], byId, { o1: { how: 'withdrawn', title: '' } }).map((r) => r.kind),
        ['row'],
    );
});
