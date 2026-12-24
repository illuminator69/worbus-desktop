/**
 * B-284: how the hero's action row fits its column, as pure functions over measured widths.
 *
 * - `full`: Play, the labelled buttons, then rating, favourite and more, on one line.
 * - `icons`: the labelled buttons show only their icon (the label is the name and the tooltip). When
 *   that is still too wide, the lesser controls leave for the row's "..." menu, one at a time.
 * - `stacked`: even that does not fit; it wraps, the end group starting its line at the left.
 *
 * Each mode's natural width is measured while that mode is on screen and kept until the row's
 * contents change, so folding to icons cannot make the row "fit" and unfold it again: the full
 * width compared against is the full layout's, not the folded one's.
 */

export interface HeroActionsFit {
    mode: HeroActionsMode;
    /** How many of the lesser controls are in the menu. */
    moved: number;
}

export type HeroActionsMode = 'full' | 'icons' | 'stacked';

export interface HeroActionsWidths {
    /** The labelled row's natural width, measured in `full`. */
    full?: number;
    /** The icon row's natural width with every control in it, whatever is in the menu now. */
    icons?: number;
    /** What the row holds (labels, which end controls): a change forgets the widths. */
    key: string;
    /** What each lesser control takes in the icon row, its gap included, in the order they leave. */
    lesser?: number[];
}

/** The items laid side by side: their widths plus one gap between each two. */
export const naturalRowWidth = (itemWidths: readonly number[], gap: number): number =>
    itemWidths.reduce((sum, width) => sum + width, 0) + Math.max(0, itemWidths.length - 1) * gap;

const sum = (numbers: readonly number[]) => numbers.reduce((total, one) => total + one, 0);

/**
 * Records the width the current fit shows. `lesser` is what each lesser control on screen takes
 * (nothing for one in the menu, whose last measure stands). Returns the same object when nothing
 * changed.
 */
export const rememberWidth = (
    widths: HeroActionsWidths,
    key: string,
    fit: HeroActionsFit,
    measured: number,
    lesser: readonly (number | undefined)[] = [],
): HeroActionsWidths => {
    const same = widths.key === key;
    if (fit.mode === 'full') {
        if (same && widths.full === measured) return widths;
        return { ...(same ? widths : { key }), full: measured };
    }
    // The contents changed while some were in the menu: what is on screen is not the whole row.
    if (!same && fit.moved > 0) return { key };
    const sizes = lesser.map((size, at) => size ?? widths.lesser?.[at] ?? 0);
    const icons = measured + sum(sizes.slice(0, fit.moved));
    if (same && widths.icons === icons && String(widths.lesser) === String(sizes)) return widths;
    return { ...(same ? widths : { key }), icons, lesser: sizes };
};

/**
 * The fit for a column `available` px wide. A width not measured yet is tried (rendered before
 * paint, then measured) rather than guessed: the full row first, then the icon row.
 */
export const heroActionsFit = (
    available: number,
    { full, icons, lesser = [] }: Omit<HeroActionsWidths, 'key'>,
): HeroActionsFit => {
    if (full === undefined || full <= available) return { mode: 'full', moved: 0 };
    if (icons === undefined) return { mode: 'icons', moved: 0 };
    for (let moved = 0; moved <= lesser.length; moved += 1) {
        if (icons - sum(lesser.slice(0, moved)) <= available) return { mode: 'icons', moved };
    }
    return { mode: 'stacked', moved: lesser.length };
};
