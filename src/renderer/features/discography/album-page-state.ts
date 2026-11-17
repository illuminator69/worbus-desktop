/**
 * navi-connect F7 (Task 6): the not-owned album page's shell, from what it knows so far.
 */

export type AlbumPageState = 'loading' | 'older' | 'ready' | 'redirect' | 'unconfigured';

export const albumPageState = (input: {
    available: boolean;
    hasRgid: boolean;
    /** The index names a Navidrome album for this release-group: the library has it. */
    ownedAlbumId: null | string;
    releasesRead: 'data' | 'null' | 'pending';
    /** The hub does not advertise `GET /lb/album/releases`. */
    routeOlder: boolean;
}): AlbumPageState => {
    if (input.ownedAlbumId) return 'redirect';
    // The page says the link has no id; there is nothing to wait for.
    if (!input.hasRgid) return 'ready';
    if (!input.available && input.releasesRead !== 'data') return 'unconfigured';
    if (input.releasesRead === 'null' && input.routeOlder) return 'older';
    if (input.releasesRead === 'pending') return 'loading';
    return 'ready';
};

/**
 * Worbus P1: what a ready page offers. `sources` is Find sources, the request box and the
 * wishlist, as before; `wishlistOnly` (downloading off) is the wishlist and one plain line in
 * their place; `adminOnly` (non-admin asks, B-408's desktop half) is the wishlist and "Only an
 * admin of this server can get albums." for a non-admin on a server that gets albums; `none` for
 * every other state. `downloadsShown` is `useLbBotDownloadsShown()` (the mode and the role);
 * `who.modeShown` is `downloadsShown(mode)` alone (an older peer's unknown mode shows them).
 */
export type AlbumPageOffer = 'adminOnly' | 'none' | 'sources' | 'wishlistOnly';

export const albumPageOffer = (
    state: AlbumPageState,
    downloadsShown: boolean,
    who: { admin: boolean; modeShown: boolean } = { admin: true, modeShown: downloadsShown },
): AlbumPageOffer => {
    if (state !== 'ready') return 'none';
    if (downloadsShown) return 'sources';
    return !who.admin && who.modeShown ? 'adminOnly' : 'wishlistOnly';
};

export interface WishlistControl {
    action: null | WishlistControlAction;
    actionLabel: null | string;
    label: string;
    note: string;
    sentence: null | string;
}

export interface WishlistControl {
    action: null | WishlistControlAction;
    actionLabel: null | string;
    label: string;
    note: string;
    sentence: null | string;
    tick: boolean;
}

/**
 * Non-admin asks (2026-11-15): the album page's wishlist control, as en.json keys. `label` is the
 * first button (it acts when `action` is `add` or `ask`, else it is a state shown disabled, with a
 * tick only when `tick`: on the list); `actionLabel` the second button's words, for `remove` or
 * `withdraw`; `sentence` the line under them; `note` the decline note, verbatim. A non-admin's add
 * is an ask while lb-bot's approval is on, and they can withdraw only their own row (B-441). An
 * admin keeps Remove and reads an ask or a decline by its name (they decide on the wishlist page).
 * With approval off an `asked` row arrives here already read as `wanted` (`wishlistAsRead`, Ruling
 * 16). An lb-bot from before asks (`legacy` rows): today's control, Remove for everyone (Ruling 17).
 * `downloadsOn` is the server's mode (`downloadsShown(mode)`), not the role.
 */
export type WishlistControlAction = 'add' | 'ask' | 'remove' | 'withdraw';

const ON_WISHLIST = 'naviConnect.request.onWishlist';

export const wishlistControl = (
    entry: null | undefined | { legacy?: boolean; mine: boolean; note: string; state: string },
    opts: { admin: boolean; asksNeedApproval: boolean; downloadsOn: boolean },
): WishlistControl => {
    const control = (
        label: string,
        action: null | WishlistControlAction = null,
        sentence: null | string = null,
        note = '',
    ): WishlistControl => ({
        action,
        actionLabel:
            action === 'remove'
                ? 'naviConnect.request.removeWishlist'
                : action === 'withdraw'
                  ? 'naviConnect.asks.withdraw'
                  : null,
        label,
        note,
        sentence,
        tick: label === ON_WISHLIST,
    });
    if (!entry) {
        return !opts.admin && opts.asksNeedApproval
            ? control('naviConnect.asks.ask', 'ask')
            : control('naviConnect.request.addWishlist', 'add');
    }
    if (entry.legacy) return control(ON_WISHLIST, 'remove');
    if (opts.admin) {
        if (entry.state === 'asked') {
            return control('naviConnect.asks.askedButton', 'remove', 'naviConnect.toFix.asksLine');
        }
        if (entry.state === 'declined') {
            return control('naviConnect.asks.declined', 'remove', null, entry.note);
        }
        return control(ON_WISHLIST, 'remove');
    }
    const own = entry.mine ? 'withdraw' : null;
    if (entry.mine && entry.state === 'asked') {
        return control('naviConnect.asks.askedButton', own, 'naviConnect.asks.asked');
    }
    if (entry.mine && entry.state === 'declined') {
        return control('naviConnect.asks.declined', own, null, entry.note);
    }
    return control(
        ON_WISHLIST,
        own,
        opts.downloadsOn ? 'naviConnect.asks.wanted' : 'naviConnect.wishlist.savedForLater',
    );
};
