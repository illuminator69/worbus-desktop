/**
 * I-085 T5: a finger or a pen goes down within TOUCH_EDGE_SLOP px of a sidebar edge or a table column
 * edge and starts the same resize the mouse starts on its 4 to 8 px handle. The mouse geometry is
 * untouched: the wider zone exists only for pointerType touch and pen, decided in the hit test below.
 */

export const TOUCH_EDGE_SLOP = 12;

export interface EdgeCandidate<T> {
    /** 'x': a vertical line the finger drags sideways (sidebar, column). 'y': a horizontal line. */
    axis: 'x' | 'y';
    id: T;
    rect: EdgeRect;
}

export interface EdgeRect {
    bottom: number;
    left: number;
    right: number;
    top: number;
}

/** The registered edge closest to the point and within the slop, or null. Ties go to the first. */
export const pickEdge = <T>(
    edges: EdgeCandidate<T>[],
    x: number,
    y: number,
    slop = TOUCH_EDGE_SLOP,
): null | T => {
    let best: null | T = null;
    let bestDistance = Infinity;
    for (const edge of edges) {
        const { rect } = edge;
        const across =
            edge.axis === 'x' ? (rect.left + rect.right) / 2 : (rect.top + rect.bottom) / 2;
        const along = edge.axis === 'x' ? y : x;
        const alongFrom = edge.axis === 'x' ? rect.top : rect.left;
        const alongTo = edge.axis === 'x' ? rect.bottom : rect.right;
        if (along < alongFrom || along > alongTo) continue;
        const distance = Math.abs((edge.axis === 'x' ? x : y) - across);
        if (distance <= slop && distance < bestDistance) {
            best = edge.id;
            bestDistance = distance;
        }
    }
    return best;
};
