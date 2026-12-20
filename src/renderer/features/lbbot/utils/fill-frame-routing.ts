/**
 * Which cached reads a `fill` frame off the hub socket makes stale (B-387, contract C5). Pure and
 * import-free so a harness can pin it; `applyFillFrame` (hooks/use-lbbot.ts) applies it.
 *
 * An album frame is applied to the ledger directly (`applyFillStatus`), so it names no read. A
 * `gap` frame is a summary, keyed by review-group id: the open gaps box and the ledger re-read at
 * once, which is how a source search started or ended on another device reaches this one's box
 * without a tap (lb-bot sends one when the search starts and when it ends).
 */

export type FrameQueryKey = readonly string[];

export const frameInvalidations = (frame: { key?: unknown; kind?: unknown }): FrameQueryKey[] => {
    const key = typeof frame.key === 'string' ? frame.key : '';
    if (frame.kind === 'gap') {
        return [...(key ? [['lbbot', 'gap', key]] : []), ['lbbot', 'fills']];
    }
    if (frame.kind === 'wishlist') return [['lbbot', 'wishlist']];
    return [];
};
