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
