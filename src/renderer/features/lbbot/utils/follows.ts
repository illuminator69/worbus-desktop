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
 * The follows page's rows: the answer's, plus each row unfollowed on this visit kept where it was
 * (`index`, its place when it was unfollowed), marked `gone` (keep your place: the row the user
 * acted on does not move, and offers "Follow again"). A row followed again is the answer's.
 */
export const followsShown = <T extends { mbid: string }>(
    current: readonly T[],
    gone: ReadonlyMap<string, { follow: T; index: number }>,
): { follow: T; gone: boolean }[] => {
    const here = new Set(current.map((f) => f.mbid));
    const rows = current.map((follow) => ({ follow, gone: false }));
    const kept = [...gone.values()]
        .filter((g) => !here.has(g.follow.mbid))
        .sort((a, b) => a.index - b.index);
    for (const g of kept) {
        rows.splice(Math.min(g.index, rows.length), 0, { follow: g.follow, gone: true });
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

/**
 * Where the Follow control stands on an artist page. `absent`: the hub or lb-bot cannot follow
 * (or said it is older: `data` null), or the artist has no MusicBrainz id. `reserved`: its place
 * kept, unseen, while the follows read is out, so its answer landing moves nothing. `shown`.
 */
export const followControlSlot = (args: {
    data: null | undefined | { follows: readonly unknown[] };
    mbid: null | string | undefined;
    supported: boolean;
}): 'absent' | 'reserved' | 'shown' => {
    if (!args.supported || !args.mbid || args.data === null) return 'absent';
    return args.data === undefined ? 'reserved' : 'shown';
};

const ORDER = ['Album', 'EP', 'Single'];

/** A type checkbox toggled; the last type left cannot be taken away (lb-bot refuses none). */
export const followToggleType = <T extends string>(types: readonly T[], type: T): T[] => {
    if (types.includes(type))
        return types.length > 1 ? types.filter((t) => t !== type) : [...types];
    return [...types, type].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
};

/**
 * A wishlist row the follows watcher made (`viaFollow`) says why it is there: to its own follower,
 * and to an admin on another user's row with that user's name. Nothing otherwise.
 */
export const followWishlistLine = (
    row: { addedBy: string; mine: boolean; viaFollow: boolean },
    admin: boolean,
): null | string => {
    if (!row.viaFollow) return null;
    if (row.mine) return 'Added by itself: you follow this artist.';
    if (admin && row.addedBy) return `Added by itself for ${row.addedBy}.`;
    return null;
};
