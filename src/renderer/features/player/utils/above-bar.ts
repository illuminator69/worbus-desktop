/** The space between the player bar and a panel over it, and the room kept at the window's top. */
const GAP = 8;

/** Mantine's offset: from the button that opens the panel to the panel's foot. */
export const offsetAbove = (button: { top: number }, bar: undefined | { top: number }): number =>
    bar ? Math.max(GAP, Math.round(button.top - bar.top) + GAP) : GAP;
