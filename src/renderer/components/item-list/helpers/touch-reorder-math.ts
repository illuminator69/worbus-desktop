/** The pure parts of a queue reorder by finger (I-085 T3): where a drop lands and when the list scrolls. */

/** The edge within a row: the upper half is `top`, the lower half `bottom`. */
export const dropEdge = (pointerY: number, rowTop: number, rowHeight: number): 'bottom' | 'top' =>
    pointerY - rowTop > rowHeight / 2 ? 'bottom' : 'top';

export interface MeasuredRow {
    height: number;
    key: string;
    top: number;
}

/**
 * The row and edge under the finger. Above the first mounted row is its top; below the last is its bottom
 * (the list is virtual: only the rows that are mounted can be measured, and the finger can be past them).
 */
export const resolveDrop = (
    rows: MeasuredRow[],
    pointerY: number,
): null | { edge: 'bottom' | 'top'; key: string } => {
    if (rows.length === 0) return null;
    const first = rows[0];
    const last = rows[rows.length - 1];
    if (pointerY < first.top) return { edge: 'top', key: first.key };
    if (pointerY >= last.top + last.height) return { edge: 'bottom', key: last.key };
    const hit = rows.find((row) => pointerY >= row.top && pointerY < row.top + row.height);
    if (hit) return { edge: dropEdge(pointerY, hit.top, hit.height), key: hit.key };
    // Over a gap (a group header row left out of `rows`): snap to the nearest edge of the rows around it.
    const before = [...rows].reverse().find((row) => row.top + row.height <= pointerY) ?? first;
    const after = rows.find((row) => row.top > pointerY) ?? last;
    const gapAbove = pointerY - (before.top + before.height);
    const gapBelow = after.top - pointerY;
    return gapAbove <= gapBelow
        ? { edge: 'bottom', key: before.key }
        : { edge: 'top', key: after.key };
};

export const AUTO_SCROLL_EDGE_PX = 40;
export const AUTO_SCROLL_SPEED_PX = 10;

/** -1 up, 1 down, 0 none: within 40 px of the list's top or bottom edge (the remote's math). */
export const autoScrollDirection = (
    pointerY: number,
    listTop: number,
    listBottom: number,
): -1 | 0 | 1 => {
    if (pointerY - listTop < AUTO_SCROLL_EDGE_PX) return -1;
    if (listBottom - pointerY < AUTO_SCROLL_EDGE_PX) return 1;
    return 0;
};

/** Which rowIndex a row key names: keys are `${tableId}-${rowIndex}` and a tableId has dashes in it. */
export const rowIndexFromKey = (key: string): number => {
    const index = Number(key.slice(key.lastIndexOf('-') + 1));
    return Number.isInteger(index) ? index : -1;
};

/**
 * A drop is cancelled, moving nothing, when the queue was replaced under the finger: the dragged songs or the
 * target are no longer in it, or the target is one of the dragged songs.
 */
export const dropStillValid = (
    draggedIds: string[],
    targetId: string,
    currentIds: string[],
): boolean => {
    if (draggedIds.length === 0 || draggedIds.includes(targetId)) return false;
    const present = new Set(currentIds);
    return present.has(targetId) && draggedIds.every((id) => present.has(id));
};

/**
 * A finger or a pen picks a queue row up by resting on it (owner's walk, 2026-12-17: drag the row itself, no
 * handle). Shorter than the browser's own long press (about 500 ms), so the row is up before the menu would
 * open; a finger that moves further than the slop first is a scroll and never picks anything up (the browser
 * takes a moving finger over after about 15 px, Task 0).
 */
export const HOLD_TO_DRAG_MS = 300;
export const HOLD_SLOP_PX = 10;

export const movedPastSlop = (dx: number, dy: number): boolean => Math.hypot(dx, dy) > HOLD_SLOP_PX;

/**
 * A long press's `contextmenu` while a row is up: once the finger has moved, it is the drag's and is dropped;
 * a finger that rested and never moved asked for the menu, so the drag gives way to it.
 */
export const contextMenuDuringDrag = (moved: boolean): 'cancel-drag' | 'suppress' =>
    moved ? 'suppress' : 'cancel-drag';
