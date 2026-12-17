import { useSyncExternalStore } from 'react';

/**
 * Select mode for a finger (I-085 T2), scoped to one list. On while the touch-opened menu's Select item is in
 * effect for a list that has the selection bar: a tap on that list's rows acts as Ctrl+click, so rows can be
 * added to and removed from the selection. It ends by the bar's Done, Escape, the selection becoming empty, or
 * the list going away (the page changes). A list is the object its `useItemListState` returns. Not persisted.
 */
let activeList: null | object = null;
const listeners = new Set<() => void>();
const withBar = new WeakSet<object>();
const emit = () => listeners.forEach((fn) => fn());

/** Is this list in Select mode (no argument: is any list)? */
export const isTouchSelecting = (list?: null | object) =>
    list === undefined ? activeList !== null : activeList !== null && activeList === list;

export const startTouchSelecting = (list: object) => {
    if (activeList === list) return;
    activeList = list;
    emit();
};

/** End the mode; with a list, only if that list is the one in it. */
export const endTouchSelecting = (list?: null | object) => {
    if (activeList === null || (list && activeList !== list)) return;
    activeList = null;
    emit();
};

/** A list that mounts the selection bar says so while it is mounted; only such a list offers Select. */
export const registerSelectBar = (list: object) => {
    withBar.add(list);
    return () => {
        withBar.delete(list);
        endTouchSelecting(list);
    };
};

export const hasSelectBar = (list: null | object | undefined): list is object =>
    !!list && withBar.has(list);

const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => {
        listeners.delete(fn);
    };
};

export const useTouchSelecting = (list: object) =>
    useSyncExternalStore(subscribe, () => isTouchSelecting(list));
