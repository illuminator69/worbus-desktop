import { useSyncExternalStore } from 'react';

/**
 * Select mode for a finger (I-085 T2). On while the touch-opened menu's Select item is in effect: a tap
 * on a list row acts as Ctrl+click, so rows can be added to and removed from the selection. It ends by
 * the selection bar's Done, Escape, or the selection becoming empty. Not persisted.
 */
let active = false;
const listeners = new Set<() => void>();

export const isTouchSelecting = () => active;

export const setTouchSelecting = (next: boolean) => {
    if (active === next) return;
    active = next;
    listeners.forEach((fn) => fn());
};

const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => {
        listeners.delete(fn);
    };
};

export const useTouchSelecting = () => useSyncExternalStore(subscribe, isTouchSelecting);
