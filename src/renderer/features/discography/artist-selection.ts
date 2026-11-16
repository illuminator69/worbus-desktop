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
 * when known, else newest first. The first `max` are checked.
 */
export const getArtistSelection = (
    items: DiscographyItem[],
    max = GET_ARTIST_MAX,
    listed: ReadonlySet<string> = new Set(),
): { checked: Set<string>; items: DiscographyItem[] } => {
    const missing = items.filter(
        (item) => item.ownership === 'missing' && !!item.rgid && !listed.has(item.rgid),
    );
    const ordered = [
        ...missing.filter((item) => item.kind === 'album').sort(byPlaysThenNewest),
        ...missing.filter((item) => item.kind !== 'album').sort(byPlaysThenNewest),
    ];
    return { checked: new Set(ordered.slice(0, max).map((item) => item.key)), items: ordered };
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

/** The one sentence the picker ends with, never a toast per failure. */
export const addedSentence = (added: number, failed: number): string => {
    const head = `Added ${added} ${added === 1 ? 'album' : 'albums'}.`;
    return failed > 0 ? `${head} ${failed} could not be added.` : head;
};
