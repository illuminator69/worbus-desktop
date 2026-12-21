/**
 * What the Wishlist page says, per row and when empty (Worbus P1, F3), and the Downloads page's
 * title and empty line (`activityPageCopy`). Pure and import-free
 * (`wishlist-copy.harness.ts` resolves the keys against en.json): the component passes each line
 * to `t(key, values)`.
 *
 * While downloading is off lb-bot does not search, so nothing here may say it does (Worbus for Android's
 * sentence, lane N ruling 1): a row says the album is kept for later, with no attempts and no
 * reason. While on - or unknown, an older peer - the copy is what the page always said.
 */

export interface CopyLine {
    key: string;
    values?: Record<string, number | string>;
}

export const wishlistRowLines = (
    downloadsShown: boolean,
    entry: { attempts: number; lastReason: string },
): { reason: null | string; status: CopyLine } => {
    if (!downloadsShown) {
        return { reason: null, status: { key: 'naviConnect.wishlist.savedForLater' } };
    }
    return {
        // lb-bot's own sentence about the last attempt, verbatim.
        reason: entry.lastReason || null,
        status:
            entry.attempts > 0
                ? { key: 'naviConnect.wishlist.stillLooking', values: { count: entry.attempts } }
                : { key: 'naviConnect.wishlist.waitingFirst' },
    };
};

/** `everyHours` is lb-bot's re-search cadence, 0 when it did not say. */
export const wishlistEmptyLine = (downloadsShown: boolean, everyHours: number): CopyLine => {
    if (!downloadsShown) return { key: 'naviConnect.wishlist.emptyOff' };
    return everyHours
        ? { key: 'naviConnect.wishlist.emptyEvery', values: { hours: everyHours } }
        : { key: 'naviConnect.wishlist.emptyPeriodically' };
};

/**
 * The Downloads page's title and empty line. While downloading is off the page is Activity (the
 * sidebar's name for it), a history to read, and its empty line says nothing of fetching or
 * searching. While on (or unknown, an older peer) it is what the page always said.
 */
export const activityPageCopy = (downloadsShown: boolean): { empty: CopyLine; title: CopyLine } =>
    downloadsShown
        ? {
              empty: { key: 'naviConnect.activityPage.empty' },
              title: { key: 'naviConnect.activityPage.titleDownloads' },
          }
        : {
              empty: { key: 'naviConnect.activityPage.emptyOff' },
              title: { key: 'naviConnect.activityPage.titleActivity' },
          };

/**
 * Why a failed row offers the wishlist (`describeFill`). While on, lb-bot re-searches a wishlisted
 * album every few hours; while off it only keeps it, so the sentence promises no search. Plain
 * English, like the rest of the fill vocabulary (PROTOCOL 15.2).
 */
export const failedRowWishlistExplain = (downloadsShown: boolean): string =>
    downloadsShown
        ? 'Nobody had it this time. The swarm changes — add it to the wishlist and lb-bot will keep looking every few hours.'
        : 'Add it to the wishlist to keep it for when your server can get albums.';

// ---------------------------------------------------------------------------
// Non-admin asks (2026-11-15): the page's sections, a row's buttons and its state line, by the same
// rules as lb-bot's own page (its `web/src/lib/wishlist.js`). A row is `wanted` (the server looks
// for it), `asked` (a non-admin asked, no admin has decided) or `declined` (an admin declined it,
// with a note). Main reads a row with no `state` (an lb-bot before asks) as `wanted`, not `mine`.
// Names (`askers`, `decidedBy`) are in an admin's answer only.
// ---------------------------------------------------------------------------

export type WishlistSection = 'asked' | 'declined' | 'list';

interface AskRow {
    askers?: { askedAt: number; user: string }[];
    decidedAt?: number;
    decidedBy?: string;
    /** Gaps and clips: "gaps" asks for an owned album's missing tracks (absent: the album). */
    kind?: string;
    /** An lb-bot from before asks (Ruling 17): today's page. */
    legacy?: boolean;
    mine: boolean;
    rgid: string;
    state: string;
}

/** A name isolated for bidi, as lb-bot's page does it: an Arabic or Hebrew name stays whole. */
const iso = (name: string): string => (name ? `\u2068${name}\u2069` : '');

/** The page's sections, in the answer's order inside each (newest first). An admin: `asked` (the
 *  "Asked for" section), `list` (the rest), `declined` (folded below). A non-admin: everything in
 *  `list`, their own rows first. */
export const wishlistSections = <T extends AskRow>(
    entries: readonly T[],
    admin: boolean,
): Record<WishlistSection, T[]> => {
    if (admin) {
        return {
            asked: entries.filter((r) => r.state === 'asked'),
            declined: entries.filter((r) => r.state === 'declined'),
            list: entries.filter((r) => r.state !== 'asked' && r.state !== 'declined'),
        };
    }
    return {
        asked: [],
        declined: [],
        list: [...entries.filter((r) => r.mine), ...entries.filter((r) => !r.mine)],
    };
};

export type WishlistRowAction = 'approve' | 'decline' | 'find' | 'remove' | 'withdraw';

/** What can be done to a row, in the order the buttons stand. An admin: Approve and Decline on an
 *  ask (only when the hub proxies the decision, `canDecide`), Approve on a declined row, Find
 *  sources where the server downloads (on an ask or a wanted row), Remove. A non-admin: Withdraw,
 *  on their own rows only (B-441). Ruling 8 (gaps and clips): a "gaps" row offers no Find sources,
 *  which would search for the whole album; its decision and removal stay. */
export const rowActions = (
    row: AskRow,
    admin: boolean,
    canDownload: boolean,
    canDecide = true,
): WishlistRowAction[] => {
    const find: WishlistRowAction[] = canDownload && row.kind !== 'gaps' ? ['find'] : [];
    // An lb-bot before asks lets anyone remove any row: today's page (Ruling 17).
    if (row.legacy) return admin ? [...find, 'remove'] : ['remove'];
    if (!admin) return row.mine ? ['withdraw'] : [];
    const decide = (actions: WishlistRowAction[]) => (canDecide ? actions : []);
    if (row.state === 'asked') return [...decide(['approve', 'decline']), ...find, 'remove'];
    if (row.state === 'declined') return [...decide(['approve']), 'remove'];
    return [...find, 'remove'];
};

/** Whether a row's note field may stay open: its ask is still listed and still this user's to decline.
 *  Decided or withdrawn elsewhere, or a role lost, it closes and what was typed is sent nowhere. */
export const declineStands = <T extends { rgid: string }>(
    rgid: string,
    entries: readonly T[],
    actionsOf: (entry: T) => WishlistRowAction[],
): boolean => entries.some((entry) => entry.rgid === rgid && actionsOf(entry).includes('decline'));

/** A row's state line: an en.json key, its values, and `at` (unix seconds) for the page's own "3
 *  days ago" (`values.ago`), 0 when there is no time. An admin: who asked and since when, or who
 *  declined; nothing for a wanted row. A non-admin: the contract's sentence for their own row,
 *  nothing for anyone else's, and nothing for their wanted row while downloading is off (it is not
 *  looked for; the row's own line says it is kept). */
export const askLine = (
    row: AskRow,
    admin: boolean,
    downloadsOn: boolean,
): (CopyLine & { at: number }) | null => {
    if (row.legacy) return null;
    if (admin) {
        if (row.state === 'asked') {
            const askers = row.askers ?? [];
            if (!askers.length) return { at: 0, key: 'naviConnect.asks.askedNoName' };
            const who = iso(askers[0].user);
            const others = askers.length - 1;
            return others
                ? {
                      at: askers[0].askedAt,
                      key: 'naviConnect.asks.askedByOthers',
                      values: { count: others, who },
                  }
                : { at: askers[0].askedAt, key: 'naviConnect.asks.askedBy', values: { who } };
        }
        if (row.state === 'declined') {
            if (!row.decidedBy) return { at: 0, key: 'naviConnect.asks.declined' };
            const who = iso(row.decidedBy);
            return row.decidedAt
                ? { at: row.decidedAt, key: 'naviConnect.asks.declinedBy', values: { who } }
                : { at: 0, key: 'naviConnect.asks.declinedByNoTime', values: { who } };
        }
        return null;
    }
    if (!row.mine) return null;
    if (row.state === 'asked') return { at: 0, key: 'naviConnect.asks.asked' };
    if (row.state === 'declined') return { at: 0, key: 'naviConnect.asks.declined' };
    return downloadsOn ? { at: 0, key: 'naviConnect.asks.wanted' } : null;
};

/** Where each row stands, decided when the page loads: a row that appears later goes to the end of
 *  its own section, and nothing already placed moves (Ruling 18: no row moves under the pointer). */
export type WishlistPlacement = Record<WishlistSection, string[]>;

const SECTIONS: readonly WishlistSection[] = ['asked', 'list', 'declined'];

export const placeRows = (
    placed: null | WishlistPlacement,
    sections: Record<WishlistSection, readonly { rgid: string }[]>,
): WishlistPlacement => {
    const known = new Set(SECTIONS.flatMap((k) => placed?.[k] ?? []));
    const next = { asked: [], declined: [], list: [] } as WishlistPlacement;
    for (const k of SECTIONS) {
        const fresh = sections[k].map((r) => r.rgid).filter((id) => !known.has(id));
        next[k] = [...(placed?.[k] ?? []), ...fresh];
    }
    return next;
};

/** How this page took a row off the list, until the next visit. */
export interface WishlistGone {
    how: 'removed' | 'withdrawn';
    title: string;
}

export type WishlistShownRow<T> =
    | { entry: T; kind: 'row' | 'stale' }
    | { how: WishlistGone['how']; kind: 'gone'; rgid: string; title: string };

/** B-507: how many people other than `me` asked for a row, from the askers an admin's answer
 *  names (distinct names, compared without case). Zero for an answer that names nobody. */
export const othersAsking = (
    askers: readonly { user: string }[] | undefined,
    me: string,
): number => {
    const mine = me.trim().toLowerCase();
    const others = new Set<string>();
    for (const asker of askers ?? []) {
        const name = asker.user.trim().toLowerCase();
        if (name !== mine || !mine) others.add(name);
    }
    return others.size;
};

/** B-521, B-522: the words a row carries about what happened to it, or null. A row gone on another
 *  device is `stale` ("No longer on the list"); one this page withdrew from that stays, because
 *  someone else still wants it, says "Withdrawn". */
export const rowNotice = (
    shown: { entry: { rgid: string }; kind: 'row' | 'stale' },
    gone: Readonly<Record<string, WishlistGone>>,
): null | string => {
    if (shown.kind === 'stale') return 'naviConnect.asks.goneElsewhere';
    return gone[shown.entry.rgid]?.how === 'withdrawn' ? 'naviConnect.asks.goneWithdrawn' : null;
};

/** B-520: the "Asked for" heading is for a server where asks wait for an admin. With approval off
 *  the rows keep their place (Ruling 18) but the heading goes. An answer that does not say keeps it. */
export const showAskedHeading = (
    askedRows: number,
    asksNeedApproval: boolean | undefined,
): boolean => askedRows > 0 && asksNeedApproval !== false;

/** Every row read during this visit, as last read (for a row that then leaves elsewhere). */
export const rememberRows = <T extends { rgid: string }>(
    seen: Readonly<Record<string, T>>,
    entries: readonly T[],
): Record<string, T> => ({ ...seen, ...Object.fromEntries(entries.map((e) => [e.rgid, e])) });

/** One section's rows as drawn: each placed row from the last read, in its place with its state
 *  now; a row this page removed or withdrew from, and the read no longer has, as a line saying so;
 *  a row gone some other way (another device) as it was last read, `stale` (dimmed, no actions),
 *  until the next visit (Ruling 18). */
export const sectionRows = <T extends { rgid: string }>(
    ids: readonly string[],
    byId: ReadonlyMap<string, T>,
    gone: Readonly<Record<string, WishlistGone>>,
    seen: Readonly<Record<string, T>>,
): WishlistShownRow<T>[] =>
    ids.flatMap((rgid): WishlistShownRow<T>[] => {
        const entry = byId.get(rgid);
        if (entry) return [{ entry, kind: 'row' }];
        const mark = gone[rgid];
        if (mark) return [{ how: mark.how, kind: 'gone', rgid, title: mark.title }];
        const last = seen[rgid];
        return last ? [{ entry: last, kind: 'stale' }] : [];
    });

/**
 * Fix round, finding 1: the cached list after a write. A refusal (409 `asks_limit`, 403
 * `not_yours`, a 503) leaves it exactly as it was - the album page's control then still asks; a
 * success that carried the caller's list after it puts that list in place (the envelope comes with
 * the re-read).
 */
export const wishlistAfterWrite = <W extends { entries: unknown[] }>(
    previous: undefined | W,
    result: { data: null | { entries: null | W['entries'] }; ok: boolean },
): undefined | W => {
    const entries = result.ok ? result.data?.entries : null;
    return previous && entries ? { ...previous, entries } : previous;
};

/**
 * Ruling 16: with lb-bot's approval switched off it sweeps waiting asks as wanted (they keep
 * `state: asked` in its answer), so the app reads them as `wanted` everywhere. On: the answer as
 * it came, the same object.
 */
export const wishlistAsRead = <
    W extends { asksNeedApproval: boolean; entries: { state: string }[] },
>(
    answer: W,
): W =>
    answer.asksNeedApproval || !answer.entries.some((e) => e.state === 'asked')
        ? answer
        : {
              ...answer,
              entries: answer.entries.map((e) =>
                  e.state === 'asked' ? { ...e, state: 'wanted' } : e,
              ),
          };

/** Fix round, finding 4: the read's cache key, per role and account (an admin's answer holds names). */
export const wishlistQueryKey = (admin: boolean, account: string): string[] => [
    'lbbot',
    'wishlist',
    admin ? 'admin' : 'user',
    account,
];

/**
 * Gaps and clips (D2): a row's label where its state words go. A "gaps" ask (an owned album's
 * missing tracks) is listed as the album, labelled "Missing tracks", in every section; an album row,
 * or a row from an lb-bot before kinds, has none.
 */
export const wishlistRowLabel = (entry: { kind?: string }): CopyLine | null =>
    entry.kind === 'gaps' ? { key: 'naviConnect.wishlist.missingTracks' } : null;

/**
 * What lb-bot's `wishlistChanged` notice re-reads, as query-key prefixes: the wishlist, and (gaps and
 * clips fix round 1, finding 5) every gaps box's gap, so an ask that left because its gaps were
 * filled never leaves a stale "Ask to fill the gaps". Only mounted queries refetch.
 */
export const wishlistChangedReads = (): string[][] => [
    ['lbbot', 'wishlist'],
    ['lbbot', 'gap'],
];

/** A wishlist write's refusal is toasted in lb-bot's words unless its caller handled it. */
export const refusalToasts = (ok: boolean, handled: boolean): boolean => !ok && !handled;
