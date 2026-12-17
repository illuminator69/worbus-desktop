import { type RefObject, useEffect } from 'react';

import {
    decideEdgeDrag,
    type EdgeCandidate,
    pickEdge,
} from '/@/renderer/components/item-list/helpers/touch-resize-edge';

/**
 * I-085 T5: lets a finger or a pen grab a resize edge from 12 px away. A handle registers its element and
 * the function its own mouse-down runs; one document listener hit-tests every touch and pen press
 * against the registered edges and, once the press has moved along the axis, calls that function with a mouse-down look-alike. The
 * handle's own mousemove and mouseup listeners then do the drag, fed from the pointer's moves, so the
 * resize is the existing one and a mouse never reaches this path.
 */

interface Registered {
    axis: 'x' | 'y';
    element: Element;
    start: (event: React.MouseEvent<HTMLDivElement>) => void;
}

const registry = new Set<Registered>();
let installed = false;

const hit = (x: number, y: number): null | Registered => {
    const edges: EdgeCandidate<Registered>[] = [];
    registry.forEach((entry) => {
        if (!entry.element.isConnected) return;
        const rect = entry.element.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return;
        edges.push({ axis: entry.axis, id: entry, rect });
    });
    return pickEdge(edges, x, y);
};

const lookAlike = (x: number, y: number) => {
    const native = new MouseEvent('mousedown', { bubbles: true, clientX: x, clientY: y });
    return {
        clientX: x,
        clientY: y,
        nativeEvent: native,
        preventDefault: () => undefined,
        stopPropagation: () => undefined,
    } as unknown as React.MouseEvent<HTMLDivElement>;
};

const feedMouse = (type: 'mousemove' | 'mouseup', x: number, y: number) => {
    document.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y }));
};

/** What the top element at the point is: a menu, a dialog or a listbox over an edge is not the edge. */
const COVERED_BY = '[role="menu"], [role="dialog"], [role="listbox"], [role="tooltip"]';

const hitUncovered = (x: number, y: number): null | Registered => {
    const target = hit(x, y);
    if (!target) return null;
    const top = document.elementFromPoint(x, y);
    return top?.closest(COVERED_BY) ? null : target;
};

/**
 * Tap versus drag. A press in the zone does nothing until the finger moves. A first move mainly along the
 * resize axis (the touch's first cancelable touchmove, before a scroll commits) starts the resize and is
 * cancelled; a tap, or a move along the other axis, is left alone: the click lands on the control and the
 * list scrolls. A finger is followed through touch events (a scroll would end its pointer events); a pen,
 * which does not scroll, through pointer events.
 */
interface Press {
    id: number;
    started: boolean;
    target: Registered;
    x0: number;
    y0: number;
}

let press: null | Press = null;
let lastX = 0;
let lastY = 0;

const endPress = () => {
    if (press?.started) feedMouse('mouseup', lastX, lastY);
    press = null;
};

const movePress = (
    x: number,
    y: number,
    event: { cancelable: boolean; preventDefault: () => void },
) => {
    if (!press) return;
    lastX = x;
    lastY = y;
    if (!press.started) {
        const decision = decideEdgeDrag(press.target.axis, x - press.x0, y - press.y0);
        if (decision === 'wait') return;
        if (decision === 'pass') {
            press = null;
            return;
        }
        press.started = true;
        press.target.start(lookAlike(press.x0, press.y0));
    }
    if (event.cancelable) event.preventDefault();
    feedMouse('mousemove', x, y);
};

const install = () => {
    if (installed || typeof document === 'undefined') return;
    installed = true;

    document.addEventListener(
        'touchstart',
        (event) => {
            // A second finger ends a resize that has started (feeds the mouseup), so no handle stays armed.
            endPress();
            const touch = event.touches[0];
            if (!touch || event.touches.length !== 1) return;
            const target = hitUncovered(touch.clientX, touch.clientY);
            if (target) {
                press = {
                    id: touch.identifier,
                    started: false,
                    target,
                    x0: touch.clientX,
                    y0: touch.clientY,
                };
                lastX = touch.clientX;
                lastY = touch.clientY;
            }
        },
        { capture: true, passive: true },
    );
    document.addEventListener(
        'touchmove',
        (event) => {
            const touch = Array.from(event.changedTouches).find((t) => t.identifier === press?.id);
            if (touch) movePress(touch.clientX, touch.clientY, event);
        },
        { capture: true, passive: false },
    );
    const touchEnd = (event: TouchEvent) => {
        if (press && Array.from(event.changedTouches).some((t) => t.identifier === press?.id)) {
            endPress();
        }
    };
    document.addEventListener('touchend', touchEnd, { capture: true });
    document.addEventListener('touchcancel', touchEnd, { capture: true });

    document.addEventListener(
        'pointerdown',
        (event) => {
            if (event.pointerType !== 'pen' || !event.isPrimary) return;
            const target = hitUncovered(event.clientX, event.clientY);
            if (!target) return;
            const id = event.pointerId;
            press = { id, started: false, target, x0: event.clientX, y0: event.clientY };
            lastX = event.clientX;
            lastY = event.clientY;
            const move = (e: PointerEvent) => {
                if (e.pointerId === id) movePress(e.clientX, e.clientY, e);
            };
            const end = (e: PointerEvent) => {
                if (e.pointerId !== id) return;
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', end);
                window.removeEventListener('pointercancel', end);
                endPress();
            };
            window.addEventListener('pointermove', move);
            window.addEventListener('pointerup', end);
            window.addEventListener('pointercancel', end);
        },
        { capture: true },
    );
};

export const useTouchResizeEdge = (
    ref: RefObject<Element | null>,
    axis: 'x' | 'y',
    start: (event: React.MouseEvent<HTMLDivElement>) => void,
    disabled = false,
) => {
    useEffect(() => {
        const element = ref.current;
        if (!element || disabled) return;
        install();
        const entry: Registered = { axis, element, start };
        registry.add(entry);
        return () => {
            registry.delete(entry);
        };
    }, [ref, axis, start, disabled]);
};
