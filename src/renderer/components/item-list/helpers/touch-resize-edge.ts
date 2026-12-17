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

/** Movement below this many px decides nothing yet (the press may still be a tap). */
export const TOUCH_DRAG_START_PX = 4;

/**
 * Tap versus drag in the zone: no movement yet waits (a tap passes through to the control under it); a first
 * move that is mainly along the resize axis starts the resize; a move mainly along the other axis passes
 * through, so the list scrolls. 'x' edges are dragged sideways, 'y' edges up and down.
 */
export const decideEdgeDrag = (
    axis: 'x' | 'y',
    dx: number,
    dy: number,
    threshold = TOUCH_DRAG_START_PX,
): 'pass' | 'resize' | 'wait' => {
    const along = Math.abs(axis === 'x' ? dx : dy);
    const across = Math.abs(axis === 'x' ? dy : dx);
    if (Math.max(along, across) < threshold) return 'wait';
    return along > across ? 'resize' : 'pass';
};
