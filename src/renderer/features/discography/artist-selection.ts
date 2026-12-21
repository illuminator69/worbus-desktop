import type { DiscographyItem } from './discography-model.ts';

/**
 * Discovery stage 2: "Get this artist", several of an artist's missing albums onto the wishlist
 * at once. Pure: plain data in, plain data out; nothing from `/@/`.
 */

/** The most an artist page puts on the wishlist from one tap (the hub has four proxy slots). */
export const GET_ARTIST_MAX = 20;

/** ListenBrainz plays first when known (most first), the uncounted after; ties newest first. */
const byPlaysThenNewest = (a: DiscographyItem, b: DiscographyItem) =>
    (b.lbPlays ?? -1) - (a.lbPlays ?? -1) || (b.year ?? -Infinity) - (a.year ?? -Infinity);

/**
 * What the picker offers: the releases the library lacks that lb-bot can name by release group,
 * not already on the wishlist, Album kind first, then the rest, each part by ListenBrainz plays
 * when known, else newest first. Only albums are checked, the first `max` of them (the owner,
 * 2026-12-22): singles, EPs and the rest are there to be ticked.
 */
export const getArtistSelection = (
    items: DiscographyItem[],
    max = GET_ARTIST_MAX,
    listed: ReadonlySet<string> = new Set(),
): { checked: Set<string>; items: DiscographyItem[] } => {
    const missing = items.filter(
        (item) => item.ownership === 'missing' && !!item.rgid && !listed.has(item.rgid),
    );
    const albums = missing.filter((item) => item.kind === 'album').sort(byPlaysThenNewest);
    const ordered = [
        ...albums,
        ...missing.filter((item) => item.kind !== 'album').sort(byPlaysThenNewest),
    ];
    return { checked: new Set(albums.slice(0, max).map((item) => item.key)), items: ordered };
};

/**
 * The list a box offers for as long as it is open: the first one there was. Each add lands on the
 * wishlist, which is read again, so what is offered shrinks under the run. Closed, nothing is held.
 */
export const heldOffer = (
    held: DiscographyItem[] | null,
    offered: DiscographyItem[],
    open: boolean,
): DiscographyItem[] | null => {
    if (!open) return null;
    return held ?? (offered.length > 0 ? offered : null);
};

/** What the button adds, of how many: the ticked albums, the other ticked releases, all missing. */
export const offerCounts = (
    items: DiscographyItem[],
    checked: ReadonlySet<string>,
): { albums: number; missing: number; others: number } => {
    const picked = items.filter((item) => checked.has(item.key));
    const albums = picked.filter((item) => item.kind === 'album').length;
    return { albums, missing: items.length, others: picked.length - albums };
};

/** A box pressed: unchecked, or checked while fewer than `max` are. A new set. */
export const toggleChoice = (
    checked: ReadonlySet<string>,
    key: string,
    max = GET_ARTIST_MAX,
): Set<string> => {
    const next = new Set(checked);
    if (next.has(key)) next.delete(key);
    else if (next.size < max) next.add(key);
    return next;
};

/**
 * The one sentence the picker ends with, never a toast per failure. An album lb-bot already had on
 * the wishlist (its answer's `added: false`) is not counted as added.
 */
export const addedSentence = (added: number, failed: number, listed = 0): string => {
    const parts = [`Added ${added} ${added === 1 ? 'album' : 'albums'}.`];
    if (failed > 0) parts.push(`${failed} could not be added.`);
    if (listed > 0)
        parts.push(`${listed} ${listed === 1 ? 'was' : 'were'} already on the wishlist.`);
    return parts.join(' ');
};

export type AddOutcome = 'added' | 'failed' | 'listed';

/**
 * The adds, one at a time (the hub has four proxy slots): the next starts when the last answered.
 * A thrown add counts as failed; progress is reported after each.
 */
export const addSequentially = async <T>(
    addOne: (item: T) => Promise<AddOutcome>,
    items: T[],
    onProgress?: (done: number, total: number) => void,
): Promise<Record<AddOutcome, number>> => {
    const counts: Record<AddOutcome, number> = { added: 0, failed: 0, listed: 0 };
    for (const [index, item] of items.entries()) {
        let outcome: AddOutcome = 'failed';
        try {
            outcome = await addOne(item);
        } catch {
            outcome = 'failed';
        }
        counts[outcome] += 1;
        onProgress?.(index + 1, items.length);
    }
    return counts;
};

/**
 * Where the page's "Get this artist" stands. `reserved`: lb-bot and the wishlist route are there
 * but nothing (yet) to get, so the button keeps its place unseen and a late answer moves nothing
 * (Ruling 11; the cost is a gap when the artist has nothing to get).
 */
export const getArtistSlot = (args: {
    available: boolean;
    /** B-504: the answers (wishlist, discography) are still on their way. Only then is the place kept. */
    loading?: boolean;
    offered: number;
    supported: boolean;
}): 'absent' | 'reserved' | 'shown' => {
    if (!args.available || !args.supported) return 'absent';
    if (args.offered > 0) return 'shown';
    return args.loading === false ? 'absent' : 'reserved';
};

/**
 * B-504: whether the hidden slot is on its way out. A slot that held its place (`reserved`) and then
 * finds nothing to get (`absent`) collapses over the fold's time instead of jumping the follow
 * button; one that was absent from the first frame never leaves, nor does any under reduced motion.
 */
export const slotLeaving = (
    leaving: boolean,
    prev: 'absent' | 'reserved' | 'shown',
    next: 'absent' | 'reserved' | 'shown',
    reducedMotion: boolean,
): boolean => {
    if (next !== 'absent') return false;
    if (prev === 'reserved') return !reducedMotion;
    return leaving;
};
