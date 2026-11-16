/**
 * `lbbot-wishlist-add`'s `data`: the album was newly put on the wishlist. lb-bot answers an album
 * already on it `ok` with `added: false`, which "Get this artist" counts apart, never as "Added".
 * An lb-bot that sends no `added` reads as added (an `ok` was an add before it said). Pure.
 */
export const wishlistNewlyAdded = (result: {
    data: null | Record<string, unknown>;
    ok: boolean;
}): boolean => result.ok && result.data?.added !== false;
