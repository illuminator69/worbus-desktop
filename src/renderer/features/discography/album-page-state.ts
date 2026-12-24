import { followWishlistLine } from '../lbbot/utils/follows.ts';

/**
 * navi-connect F7 (Task 6): the not-owned album page's shell, from what it knows so far.
 */

export type AlbumPageState = 'loading' | 'older' | 'ready' | 'redirect' | 'unconfigured';

export const albumPageState = (input: {
    available: boolean;
    /** Not available because the app is still connecting to the server. */
    connecting?: boolean;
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
    if (!input.available && input.releasesRead !== 'data') {
        return input.connecting ? 'loading' : 'unconfigured';
    }
    if (input.releasesRead === 'null' && input.routeOlder) return 'older';
    if (input.releasesRead === 'pending') return 'loading';
    return 'ready';
};

/**
 * Worbus P1: what a ready page offers. `sources` is Find sources, the request box and the
 * wishlist, as before; `wishlistOnly` (downloading off) is the wishlist and one plain line in
 * their place; `adminOnly` (non-admin asks, B-408's desktop half) is the wishlist alone, for a
 * non-admin on a server that gets albums (since D3 with no line of its own); `none` for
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

/**
 * The one line under the not-owned page's buttons, as an en.json key ('' for none): where this
 * person's ask stands when there is one to say (`wishlistControl`'s sentence), else, on a server
 * that does not get albums, that it is not set up to. Gaps and clips (D3, the owner 2026-11-17): a
 * non-admin who has not asked gets no line - "Only an admin of this server can get albums." is gone;
 * "Ask for this album" says an admin decides once asked.
 */
export const albumPageLine = (sentence: null | string, offer: AlbumPageOffer): string =>
    sentence ?? (offer === 'wishlistOnly' ? 'naviConnect.albumPage.downloadsOff' : '');

export interface WishlistControl {
    action: null | WishlistControlAction;
    actionLabel: null | string;
    /** Follow an artist (I-007): why a follow put the row there (`followWishlistLine`), plain
     *  text; null for any other row. */
    followLine: null | string;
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
    entry:
        | null
        | undefined
        | {
              addedBy?: string;
              legacy?: boolean;
              mine: boolean;
              note: string;
              state: string;
              viaFollow?: boolean;
          },
    opts: { admin: boolean; asksNeedApproval: boolean; downloadsOn: boolean; me?: string },
): WishlistControl => {
    // Ruling 16: whose follow added it, by the signed-in user's name (`me`).
    const followLine = entry
        ? followWishlistLine(
              { addedBy: entry.addedBy ?? '', viaFollow: entry.viaFollow === true },
              opts.me ?? '',
          )
        : null;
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
        followLine,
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

/** A wishlist row as the gaps box reads it (`kind` absent: an lb-bot before kinds, an album). */
interface GapAskRow {
    kind?: string;
    legacy?: boolean;
    mine: boolean;
    note: string;
    rgid: string;
    state: string;
}

/**
 * Gaps and clips (D2): a non-admin's ask to fill an owned album's gaps, in the gaps box where an
 * admin's Fill gaps sits, as `wishlistControl`'s keys. The box's row is the wishlist row for the
 * gap's release-group whose `kind` is "gaps" (lb-bot keeps one row per rgid; an album row there is
 * not this ask, and asking turns it into one). No row: "Ask to fill the gaps", approval on or off.
 * Asked, declined and Withdraw are the album ask's; wanted says the server is looking for the
 * missing tracks. Null where no ask can be made: a gap with no `rgid` (an lb-bot before this round,
 * which would take the add for the whole album), or a server that does not get albums and no ask
 * already made (one made still says where it stands), or a hub that does not say it passes `kind`
 * (`kindOk`: `HUB_WISHLIST_KIND` in welcome.features), which would strip it and turn the ask into a
 * whole-album download. `downloadsOn` is the server's mode.
 */
export const gapAskControl = (
    gap: { rgid: string },
    entries: null | readonly GapAskRow[] | undefined,
    opts: { asksNeedApproval: boolean; downloadsOn: boolean; kindOk?: boolean },
): null | WishlistControl => {
    if (!gap.rgid) return null;
    const entry = entries?.find((e) => e.rgid === gap.rgid && e.kind === 'gaps') ?? null;
    // Ruling 3 (b): a hub that does not pass `kind` would make the ask a whole-album download.
    if (!entry && (!opts.downloadsOn || !opts.kindOk)) return null;
    const control = wishlistControl(entry, { ...opts, admin: false });
    if (!entry) return { ...control, action: 'ask', label: 'naviConnect.asks.askGaps' };
    return control.sentence === 'naviConnect.asks.wanted'
        ? { ...control, sentence: 'naviConnect.asks.wantedGaps' }
        : control;
};

/**
 * A refused gaps ask: 409 `no_gaps` (lb-bot no longer has the album incomplete: filled meanwhile, or
 * rescanned) or 409 `owned_in_part` (Ruling 3c: lb-bot took the add as an album's for an album it holds
 * in part) re-reads the box, which then shows where the album stands; any other refusal says
 * lb-bot's sentence (`asks_limit`: the limit's words), as an album ask does.
 */
export const gapAskRefused = (code: string | undefined): 'reread' | 'say' =>
    code === 'no_gaps' || code === 'owned_in_part' ? 'reread' : 'say';

/** The hub's `welcome.features` name for "the wishlist add passes `kind`" (Ruling 3a, lane H). */
export const HUB_WISHLIST_KIND = 'wishlistKind';
