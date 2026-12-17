import { useSyncExternalStore } from 'react';

/**
 * `data-touched` (I-085 T3/T4): the one row or card a finger or a pen last went down on. Decided per gesture
 * by `pointerType`; a mouse never sets it, so mouse rows and cards look as they do today. One document
 * listener owns it: the next touch elsewhere moves it, a touch on nothing clears it.
 *
 * A table row is many cells sharing one `data-row-index`; a virtualized list unmounts and remounts them as it
 * scrolls, so the attribute is put back by a MutationObserver on the row's grid while it is the owner. Any
 * other element opts in with `data-touch-scope` and gets the attribute itself.
 */

export type TouchedOwner = null | { key: string; kind: 'row' | 'scope' };

export const isFingerOrPen = (pointerType: string | undefined) =>
    pointerType === 'touch' || pointerType === 'pen';

let owner: TouchedOwner = null;
let scopeElement: Element | null = null;
let observer: MutationObserver | null = null;
let rafId: null | number = null;
/** The press that made the current owner (null when the owner did not change on the last press). */
let ownerMadeBy: Event | null = null;
const listeners = new Set<() => void>();

const rowCells = (key: string) => document.querySelectorAll(`[data-row-index="${key}"]`);

const apply = () => {
    rafId = null;
    if (owner?.kind === 'row') {
        rowCells(owner.key).forEach((node) => {
            if (!node.hasAttribute('data-touched')) node.setAttribute('data-touched', 'true');
        });
    }
};

const clear = () => {
    document
        .querySelectorAll('[data-touched]')
        .forEach((node) => node.removeAttribute('data-touched'));
    observer?.disconnect();
    observer = null;
    scopeElement = null;
    if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
    }
};

/** Returns whether the owner changed. */
const setOwner = (next: TouchedOwner, element: Element | null): boolean => {
    if (owner?.key === next?.key && owner?.kind === next?.kind && scopeElement === element)
        return false;
    clear();
    owner = next;
    scopeElement = element;
    if (next?.kind === 'row') {
        apply();
        const grid = rowCells(next.key)[0]?.closest('[role="grid"]');
        if (grid) {
            observer = new MutationObserver(() => {
                if (rafId === null) rafId = requestAnimationFrame(apply);
            });
            observer.observe(grid, { childList: true, subtree: true });
        }
    } else if (next?.kind === 'scope') {
        element?.setAttribute('data-touched', 'true');
    }
    listeners.forEach((fn) => fn());
    return true;
};

/** What the owner is after a press on `target`: the row or scope it is inside, or nothing. */
export const ownerFromTarget = (
    target: unknown,
): { element: Element | null; keep?: true; owner: TouchedOwner } => {
    const el = target instanceof Element ? target : null;
    if (!el) return { element: null, owner: null };
    // A press on a handle that belongs to the row keeps that row as the owner.
    if (el.closest('[data-touch-keep]')) return { element: null, keep: true, owner: null };
    const scope = el.closest('[data-touch-scope]');
    const row = el.closest('[data-row-index]');
    // A scope owns only the touches that land on no row: a row inside it (the full-screen player's queue)
    // is the nearer owner, and the scope still reaches its controls through `:has([data-touched])`.
    if (scope && !(row && scope.contains(row))) {
        const id = scope.getAttribute('data-touch-scope') || 'scope';
        return { element: scope, owner: { key: id, kind: 'scope' } };
    }
    const key = row?.getAttribute('data-row-index');
    if (key) return { element: null, owner: { key, kind: 'row' } };
    return { element: null, owner: null };
};

let installed = false;

export const installTouchedOwner = () => {
    if (installed || typeof document === 'undefined') return;
    installed = true;
    document.addEventListener(
        'pointerdown',
        (event) => {
            const { element, keep, owner: next } = ownerFromTarget(event.target);
            if (keep) return;
            if (isFingerOrPen(event.pointerType)) {
                ownerMadeBy = setOwner(next, element) ? event : null;
                return;
            }
            // A mouse never sets an owner, but a press outside the touched one ends its reveal
            // (a touch laptop used with a trackpad).
            if (owner && (next?.key !== owner.key || next.kind !== owner.kind)) clearTouched();
        },
        { capture: true, passive: true },
    );
};

export const getTouchedKey = () => owner?.key ?? null;

/**
 * Whether this press is the one that made the current owner. A handler on the element runs after the document
 * listener (and after React has re-rendered for it), so the element already reads as touched; this tells a
 * first touch, which reveals, from a press on an element already revealed.
 */
export const isOwnerMadeBy = (event: Event) => ownerMadeBy === event;

export const clearTouched = () => {
    setOwner(null, null);
};

const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => {
        listeners.delete(fn);
    };
};

export const useTouchedKey = () => useSyncExternalStore(subscribe, getTouchedKey);

/** Whether this element (one that carries `data-touch-scope`) is the one a finger or pen last went down on. */
export const useIsTouchedElement = (ref: { current: Element | null }) =>
    useSyncExternalStore(subscribe, () => scopeElement !== null && scopeElement === ref.current);

installTouchedOwner();
