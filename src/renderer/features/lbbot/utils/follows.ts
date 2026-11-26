/**
 * Follow an artist (I-007): the app's own mark, pure (`follows.harness.ts`).
 *
 * "Followed" is never a Fresh field (contract Ruling 2): the hub caches Fresh per class of caller,
 * so a per-user mark in that body would cross users. Each app reads `GET /lb/follows` and marks a
 * row itself: followed when any of its credited artists is one the caller follows (a co-credit is
 * shown; only the first credited artist is added by itself, Ruling 6, which is lb-bot's side).
 */

/** The caller's followed MusicBrainz artist ids, lower case; empty with no answer. */
export const followedMbids = (
    answer: null | undefined | { follows: readonly { mbid: string }[] },
): Set<string> => new Set((answer?.follows ?? []).map((f) => f.mbid.toLowerCase()));

/** A row is followed when any credited artist is in the set. */
export const isFollowed = (
    row: { artistMbids: readonly string[] },
    followed: ReadonlySet<string>,
): boolean => followed.size > 0 && row.artistMbids.some((mbid) => followed.has(mbid.toLowerCase()));

/**
 * The follows read's key: one per role and account, as the wishlist's (`wishlistQueryKey`). The
 * answer is the caller's own, and `autoMeans` follows the role, so after another account's sign-in
 * or a demotion the other answer is never the one shown.
 */
export const followsQueryKey = (admin: boolean, account: string): string[] => [
    'lbbot',
    'follows',
    admin ? 'admin' : 'user',
    account,
];

/** The cache after a write: the write's answer (the follows body after it), or as it was on a
 *  refusal. */
export const followsAfterWrite = <T>(
    previous: T | undefined,
    result: { data: null | T; ok: boolean },
): T | undefined => (result.ok && result.data ? result.data : previous);

// ---------------------------------------------------------------------------
// The follows page's words (Task D2). Types are structural so this file stays importable from
// a node harness without the shared types' path aliases.
// ---------------------------------------------------------------------------

const TYPE_WORDS: [string, string][] = [
    ['Album', 'Albums'],
    ['EP', 'EPs'],
    ['Single', 'Singles'],
];

/** A follow's types as a phrase: "Albums and EPs", "Albums, EPs and Singles". */
export const followTypesWords = (types: readonly string[]): string => {
    const words = TYPE_WORDS.filter(([type]) => types.includes(type)).map(([, word]) => word);
    if (words.length <= 1) return words[0] ?? '';
    return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
};

/** A follow's newest recorded release: "Coming <date>: <title>", "Out <date>: <title>". */
export const followLastLine = (
    last: null | { releaseDate: string; state: string; title: string },
): string => {
    if (!last) return 'Nothing seen yet';
    return `${last.state === 'upcoming' ? 'Coming' : 'Out'} ${last.releaseDate}: ${last.title}`;
};

/**
 * A recorded release's state in words, and the note to show under it. lb-bot's note is shown for
 * `waiting` (in the words) and `owned` (as its own line) only: an `added` release's note is a code
 * (`already_on_list`, contract change). An `added` release whose wishlist row is `asked` was a
 * non-admin's automatic ask (Ruling 1): "Asked for".
 */
export const followReleaseWords = (
    release: { note: string; state: string },
    wishlistState?: string,
): { note: string; words: string } => {
    switch (release.state) {
        case 'added':
            // An admin's decision on the row the watcher added reads as one (Ruling 24).
            if (wishlistState === 'declined') return { note: '', words: 'An admin declined it.' };
            return { note: '', words: wishlistState === 'asked' ? 'Asked for' : 'On the wishlist' };
        case 'owned':
            return { note: release.note, words: 'In your library' };
        case 'removed':
            return { note: '', words: 'Removed from the wishlist' };
        case 'upcoming':
            return { note: '', words: 'Coming' };
        case 'waiting':
            return { note: '', words: release.note ? `Waiting: ${release.note}` : 'Waiting' };
        default:
            return { note: '', words: 'Out' };
    }
};

/**
 * The follows page's status line (contract copy): a failed pass says when and that nothing was
 * added; otherwise when the watcher last checked. '' before the first check since lb-bot started.
 * `clock` and `relative` take unix seconds.
 */
export const followsStatusLine = (
    answer: { checkedAt: null | number; lastError: string; lastErrorAt: null | number },
    format: { clock: (seconds: number) => string; relative: (seconds: number) => string },
): string => {
    if (answer.lastError && answer.lastErrorAt !== null) {
        return `ListenBrainz did not answer at ${format.clock(answer.lastErrorAt)}. Nothing was added.`;
    }
    if (answer.checkedAt !== null) return `Checked ${format.relative(answer.checkedAt)}.`;
    return '';
};

/**
 * The follows page's rows: the answer's, with each artist acted on during this visit (`acted`:
 * unfollowed, or unfollowed and followed again) kept where it was (`index`, its place when it was
 * unfollowed). One the answer no longer has is `gone` (dimmed, "Follow again"); one followed again
 * is the answer's row, still at that place, although lb-bot now lists it first (`followed_at` is
 * new): the row the user acted on does not move (review I2, Ruling 14). The next visit shows
 * lb-bot's order.
 */
export const followsShown = <T extends { mbid: string }>(
    current: readonly T[],
    acted: ReadonlyMap<string, { follow: T; index: number }>,
): { follow: T; gone: boolean }[] => {
    const byMbid = new Map(current.map((f) => [f.mbid, f]));
    const rows = current
        .filter((f) => !acted.has(f.mbid))
        .map((follow) => ({ follow, gone: false }));
    const kept = [...acted.values()].sort((a, b) => a.index - b.index);
    for (const g of kept) {
        const now = byMbid.get(g.follow.mbid);
        rows.splice(Math.min(g.index, rows.length), 0, {
            follow: now ?? g.follow,
            gone: !now,
        });
    }
    return rows;
};

// ---------------------------------------------------------------------------
// The Follow control and the wishlist line (Task D3). The copy is the contract's, identical on
// Android.
// ---------------------------------------------------------------------------

export const FOLLOW_LABELS = { follow: 'Follow', following: 'Following' } as const;

/** The server stop's sentence (`autoAddOn: false`). */
export const FOLLOW_STOP = 'Adding by itself is turned off on this server.';

/** The switch's name in the Following menu. */
export const FOLLOW_SWITCH = 'Add new albums by itself';

const SWITCH_LINES: Record<string, string> = {
    add: 'Each new album goes on the wishlist on its release day.',
    ask: 'Each new album is asked for on its release day. An admin approves it.',
    list: 'Each new album goes on the wishlist on its release day, saved for when this server can get albums.',
};

/** What turning the switch on would do for this caller now (`autoMeans`). */
export const followSwitchLine = (autoMeans: string): string =>
    SWITCH_LINES[autoMeans] ?? SWITCH_LINES.add;

/** The follows read is in flight with no answer yet (react-query's `fetchStatus`). */
export const followsReadPending = (query: { data: unknown; fetchStatus: string }): boolean =>
    query.data === undefined && query.fetchStatus === 'fetching';

/**
 * Where the Follow control stands on an artist page. `absent`: the hub or lb-bot cannot follow
 * (or said it is older: `data` null), the artist has no MusicBrainz id, or there is no answer and
 * none on its way (lb-bot unavailable, or a read that failed with no earlier answer; review I1, as
 * `getArtistSlot`). `reserved`: its place kept, unseen, only while a read is in flight, so its
 * answer landing moves nothing. `shown` once there is an answer (kept while lb-bot is down).
 */
export const followControlSlot = (args: {
    available: boolean;
    data: null | undefined | { follows: readonly unknown[] };
    fetching: boolean;
    mbid: null | string | undefined;
    supported: boolean;
}): 'absent' | 'reserved' | 'shown' => {
    if (!args.supported || !args.mbid || args.data === null) return 'absent';
    if (args.data !== undefined) return 'shown';
    return args.available && args.fetching ? 'reserved' : 'absent';
};

/** A follows-page row's line for its switch: on, or the server stop while that is on (Ruling 13). */
export const followRowAutoLine = (auto: boolean, autoAddOn: boolean): null | string => {
    if (!auto) return null;
    return autoAddOn ? 'Adds by itself' : FOLLOW_STOP;
};

/**
 * The follows page's kept rows, held outside the page (B-566): resizing the window across the
 * layout breakpoint remounts the page, and a row kept in place ("Follow again") must survive
 * that and go only when the page is left. The page `hold`s on mount and `release`s on unmount;
 * a release drops the set only after `defer` runs (a remount holds again in the same commit,
 * before it does). `defer` returns its cancel.
 */
export const followsKept = <T>(defer: (fn: () => void) => () => void) => {
    let kept = new Map<string, T>();
    let holders = 0;
    let cancel: (() => void) | null = null;
    return {
        get: () => kept,
        hold: () => {
            holders += 1;
            cancel?.();
            cancel = null;
        },
        release: () => {
            holders = Math.max(0, holders - 1);
            if (holders > 0) return;
            cancel?.();
            cancel = defer(() => {
                cancel = null;
                if (holders === 0) kept = new Map();
            });
        },
        set: (next: Map<string, T>) => {
            kept = next;
        },
    };
};

const ORDER = ['Album', 'EP', 'Single'];

/** A type checkbox toggled; the last type left cannot be taken away (lb-bot refuses none). */
export const followToggleType = <T extends string>(types: readonly T[], type: T): T[] => {
    if (types.includes(type))
        return types.length > 1 ? types.filter((t) => t !== type) : [...types];
    return [...types, type].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
};

/**
 * Why a follow put a wishlist row there (Ruling 16). lb-bot's `viaFollow` is per caller: true for
 * the row's adder through a follow, or for any admin. `addedBy` is in an admin's answer only. So:
 * the signed-in user's own follow ("you follow") when nobody else is named, the adder's name when
 * it is someone else, nothing without `viaFollow`. Never from `mine` alone: an asker is `mine` too.
 */
export const followWishlistLine = (
    row: { addedBy: string; viaFollow: boolean },
    me: string,
): null | string => {
    if (!row.viaFollow) return null;
    if (!row.addedBy || row.addedBy === me) return 'Added by itself: you follow this artist.';
    return `Added by itself for ${row.addedBy}.`;
};
