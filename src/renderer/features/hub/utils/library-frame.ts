/**
 * Non-admin asks (2026-11-15): what a `library` frame asks of the app (`library-frame.harness.ts`).
 * `wishlistChanged` (lb-bot's notice after an ask, a decision, a withdrawal; it names nothing and
 * goes to every user, PROTOCOL §15.1) is a wishlist re-read only: it is not a library change, and an
 * app that answered it with a library refresh would do one per ask. Every other event (`albumPlaced`,
 * `albumIndexed`, `artistScanned`, none) is the library refresh it always was.
 */
export const libraryFrameAction = (msg: { event?: unknown }): 'library' | 'wishlist' =>
    msg.event === 'wishlistChanged' ? 'wishlist' : 'library';
