import { type RefObject, useEffect } from 'react';

import {
    type EdgeCandidate,
    pickEdge,
} from '/@/renderer/components/item-list/helpers/touch-resize-edge';
import { isFingerOrPen } from '/@/renderer/components/item-list/helpers/touched';

/**
 * I-085 T5: lets a finger or a pen grab a resize edge from 12 px away. A handle registers its element and
 * the function its own mouse-down runs; one document listener hit-tests every touch and pen pointerdown
 * against the registered edges and, on a hit, calls that function with a mouse-down look-alike. The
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

const install = () => {
    if (installed || typeof document === 'undefined') return;
    installed = true;

    // A touch sequence that starts on the zone must not also scroll or click what is under it.
    document.addEventListener(
        'touchstart',
        (event) => {
            const touch = event.touches[0];
            if (touch && event.cancelable && hit(touch.clientX, touch.clientY)) {
                event.preventDefault();
            }
        },
        { capture: true, passive: false },
    );

    document.addEventListener(
        'pointerdown',
        (event) => {
            if (!isFingerOrPen(event.pointerType) || !event.isPrimary) return;
            const target = hit(event.clientX, event.clientY);
            if (!target) return;

            const id = event.pointerId;
            let lastX = event.clientX;
            let lastY = event.clientY;
            const move = (e: PointerEvent) => {
                if (e.pointerId !== id) return;
                lastX = e.clientX;
                lastY = e.clientY;
                feedMouse('mousemove', lastX, lastY);
            };
            const end = (e: PointerEvent) => {
                if (e.pointerId !== id) return;
                window.removeEventListener('pointermove', move);
                window.removeEventListener('pointerup', end);
                window.removeEventListener('pointercancel', end);
                feedMouse('mouseup', lastX, lastY);
            };
            window.addEventListener('pointermove', move);
            window.addEventListener('pointerup', end);
            window.addEventListener('pointercancel', end);
            target.start(lookAlike(event.clientX, event.clientY));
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
