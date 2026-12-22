/**
 * Which songs of a long list are shown in the page: a saved queue can hold a thousand (I-087), which
 * at about 50 px a row would push everything under it 50,000 px down. It opens with a few and grows
 * by a step at a time, both ways, only when asked. Pure, so `song-peek.harness.ts` runs it.
 */

export const PEEK_SONGS = 10;
export const PEEK_STEP = 50;

/** The shown songs: `from` is the first, `to` is one past the last. */
export interface Peek {
    from: number;
    to: number;
}

/** From `start` on; near the end of the list, its last ones, so the first look is a full one. */
export const openPeek = (total: number, start = 0): Peek => {
    const from = Math.max(0, Math.min(Math.floor(start) || 0, total - PEEK_SONGS));
    return { from, to: Math.min(total, from + PEEK_SONGS) };
};

/** The same place in a list that changed length under it. */
export const keepPeek = (peek: Peek, total: number): Peek => {
    if (peek.to <= total) return peek;
    const size = Math.max(PEEK_SONGS, peek.to - peek.from);
    return { from: Math.max(0, Math.min(peek.from, total - size)), to: total };
};

export const earlierCount = (peek: Peek): number => Math.min(PEEK_STEP, peek.from);

export const moreCount = (peek: Peek, total: number): number =>
    Math.min(PEEK_STEP, Math.max(0, total - peek.to));

export const showEarlier = (peek: Peek): Peek => ({
    ...peek,
    from: peek.from - earlierCount(peek),
});

export const showMore = (peek: Peek, total: number): Peek => ({
    ...peek,
    to: peek.to + moreCount(peek, total),
});
