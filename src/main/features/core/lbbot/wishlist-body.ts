import type {
    LbBotWishlist,
    LbBotWishlistAsker,
    LbBotWishlistEntry,
    LbBotWishlistKind,
    LbBotWishlistState,
    LbBotWishlistWrite,
} from '../../../../shared/types/lbbot-types.ts';

/**
 * The wishlist's answers as main hands them to the renderer (`wishlist-body.harness.ts`). Pure.
 *
 * The wishlist exists for one failure, `no_source`: lb-bot never auto-retries it (it already walked
 * its whole ranked source list), but the Soulseek swarm changes over hours, so the retry is a slow
 * periodic re-search against a persisted list. Non-admin asks (2026-11-15) give each row a `state`
 * and say whose it is; an lb-bot from before them sends neither, and its rows read `wanted`, not
 * `mine`.
 *
 * NOTE the envelope key is `wishlist`, not `entries`. Reading the wrong one is not an error
 * anywhere: it yields an empty array, and an empty wishlist is an ordinary state, so the page would
 * have said "nothing on the wishlist" forever.
 */

type Json = Record<string, unknown>;

const str = (value: unknown): string => (typeof value === 'string' ? value : '');
const num = (value: unknown): number => {
    const n = typeof value === 'string' ? Number(value) : (value as number);
    return Number.isFinite(n) ? n : 0;
};

const STATES: readonly LbBotWishlistState[] = ['wanted', 'asked', 'declined'];

/** A row's kind; missing or unknown is `album` (an lb-bot before kinds, gaps and clips). */
const kindOf = (value: unknown): LbBotWishlistKind => (value === 'gaps' ? 'gaps' : 'album');

/** A row's state; missing or unknown is `wanted` (an lb-bot before asks). */
const stateOf = (value: unknown): LbBotWishlistState =>
    STATES.includes(value as LbBotWishlistState) ? (value as LbBotWishlistState) : 'wanted';

const askersOf = (value: unknown): LbBotWishlistAsker[] =>
    Array.isArray(value)
        ? value.flatMap((a): LbBotWishlistAsker[] => {
              if (!a || typeof a !== 'object') return [];
              const user = str((a as Json).user);
              return user ? [{ askedAt: num((a as Json).askedAt), user }] : [];
          })
        : [];

export const wishlistEntry = (row: unknown): LbBotWishlistEntry[] => {
    if (!row || typeof row !== 'object') return [];
    const r = row as Json;
    const rgid = str(r.rgid);
    if (!rgid) return [];
    return [
        {
            addedAt: num(r.addedAt),
            addedBy: str(r.addedBy),
            artist: str(r.artist),
            askedAt: num(r.askedAt),
            askers: askersOf(r.askers),
            attempts: num(r.attempts),
            decidedAt: num(r.decidedAt),
            decidedBy: str(r.decidedBy),
            kind: kindOf(r.kind),
            lastReason: str(r.lastReason),
            lastTriedAt: num(r.lastTriedAt),
            legacy: typeof r.state !== 'string',
            mine: r.mine === true,
            note: str(r.note),
            rgid,
            state: stateOf(r.state),
            title: str(r.title),
            // Follow an artist (I-007): the follows watcher made this row; only a true `true`.
            viaFollow: r.viaFollow === true,
        },
    ];
};

const entriesOf = (value: unknown): LbBotWishlistEntry[] =>
    Array.isArray(value) ? value.flatMap(wishlistEntry) : [];

/** `GET /lb/wishlist`'s answer. Approval reads off unless lb-bot said on (see the type). */
export const wishlistBody = (data: Json): LbBotWishlist => ({
    asksNeedApproval: data.asksNeedApproval === true,
    asksWaiting: num(data.asksWaiting),
    asksWaitingMax: num(data.asksWaitingMax) || 20,
    cooldownSeconds: num(data.cooldownSeconds),
    entries: entriesOf(data.wishlist),
    intervalSeconds: num(data.intervalSeconds),
});

/** A write's answer (`POST /lb/wishlist`, `/remove`, `/decide`): what it says, nothing claimed. */
export const wishlistWrite = (data: unknown): LbBotWishlistWrite => {
    const d = data && typeof data === 'object' ? (data as Json) : {};
    return {
        added: d.added === true,
        changed: d.changed === true,
        entries: Array.isArray(d.wishlist) ? entriesOf(d.wishlist) : null,
        removed: d.removed === true,
        row: wishlistEntry(d.row)[0] ?? null,
        state: stateOf(d.state),
        withdrawn: d.withdrawn === true,
    };
};
