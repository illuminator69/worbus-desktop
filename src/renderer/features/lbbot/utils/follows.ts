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
