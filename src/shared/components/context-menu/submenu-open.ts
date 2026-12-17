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
export const submenuOpenAllowed = (cause: string | undefined): boolean =>
    cause === 'touch' || cause === 'pen' || cause === 'key';
