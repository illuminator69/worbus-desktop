/**
 * What made a submenu ask to open: the pointer type of the press on its row, `key` for ArrowRight,
 * Enter or Space, `mouse` for pointer movement. Anything else (or nothing) is treated as the mouse.
 */
export type SubmenuOpenCause = 'key' | 'mouse' | 'pen' | 'touch';

/**
 * Radix reports every open through `onOpenChange`, including the one its own hover delay causes. The
 * mouse is served by this menu's 150 ms hover timers, so an open from the mouse (or from a cause we do
 * not know) is ignored; a touch or pen tap and the keyboard are accepted. Closing is always accepted
 * and never reaches this function.
 */
/**
 * Radix also asks to close a submenu, e.g. when focus leaves its row, and the pointer moves focus onto the
 * row's inner item on every mouse move. A submenu the mouse opened is closed only by this menu's own hover
 * timers, as before the touch work; one a finger, a pen or the keyboard opened closes when Radix says so
 * (a press outside it, Escape, ArrowLeft).
 */
export const submenuCloseAllowed = (openedBy: SubmenuOpenCause): boolean => openedBy !== 'mouse';

/** How long a finger or a pen rests on a submenu row before it opens, and how far it may drift meanwhile. */
export const SUBMENU_REST_MS = 300;
export const SUBMENU_REST_SLOP_PX = 10;

export const submenuOpenAllowed = (cause: string | undefined): boolean =>
    cause === 'touch' || cause === 'pen' || cause === 'key';

/**
 * Whether a click on a submenu row's inner item is taken over to open the submenu instead of running the
 * item's own action (Play, the three radios, Add to playlist). Only a finger or a pen tap is: Enter and Space
 * click the focused item exactly as before, so the keyboard still plays; ArrowRight (and Enter or Space on
 * a row whose own item does nothing) opens through Radix's own key handling, accepted by `submenuOpenAllowed`.
 */
export const clickOpensSubmenu = (cause: string | undefined): boolean =>
    cause === 'touch' || cause === 'pen';
