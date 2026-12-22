/**
 * Which box is open in the page, for which album or artist: what a pop-up window's own state was.
 * "Open" means this session's user asked for it; it ends on close or when the app restarts and is
 * never persisted. Kept outside React so a box survives its page mounting again under a new id.
 * Pure (no imports), so `page-boxes.harness.ts` runs it.
 */

export type PageBoxKind =
    | 'albumMatch'
    | 'artistMatch'
    | 'getArtist'
    | 'moodMix'
    | 'newMix'
    | 'savedQueue';

export const pageBoxKey = (kind: PageBoxKind, id: string): string => `${kind}:${id}`;

/** The control that opened a box, which gets focus back when it closes. */
export interface PageBoxOpener {
    focus: () => void;
    isConnected: boolean;
}

/** Escape as "close this": not the one that cancels a word an input method is composing. */
export const escapePressed = (event: {
    key: string;
    nativeEvent: { isComposing: boolean };
}): boolean => event.key === 'Escape' && !event.nativeEvent.isComposing;

interface OpenBox {
    ask: 'focus' | 'scroll' | null;
    askCount: number;
    opener: null | PageBoxOpener;
    view: string;
}

export const createPageBoxes = () => {
    const boxes = new Map<string, OpenBox>();
    const listeners = new Set<() => void>();
    // Never reset, so a box closed and opened again does not repeat a count it had.
    let asks = 0;
    const emit = () => {
        for (const listener of listeners) listener();
    };
    return {
        /** Goes up on every open and move, so a box already open draws again and answers the ask. */
        askCount: (key: string): number => boxes.get(key)?.askCount ?? 0,
        /** `giveFocusBack` false: something else the user pressed closes it, and focus is there. */
        close: (key: string, giveFocusBack = true) => {
            const box = boxes.get(key);
            if (!box) return;
            boxes.delete(key);
            emit();
            if (giveFocusBack && box.opener?.isConnected) box.opener.focus();
        },
        isOpen: (key: string): boolean => boxes.has(key),
        /** Keeps an open box open under a new key. */
        move: (from: string, to: string) => {
            const box = boxes.get(from);
            if (!box || from === to) return;
            boxes.delete(from);
            asks += 1;
            boxes.set(to, { ...box, ask: 'scroll', askCount: asks });
            emit();
        },
        /** `view`: which of a box's contents was asked for, where it has more than one. */
        open: (key: string, opener: null | PageBoxOpener = null, view = '') => {
            asks += 1;
            boxes.set(key, { ask: 'focus', askCount: asks, opener, view });
            emit();
        },
        subscribe: (listener: () => void) => {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        /** Once per ask: bring the box into view and give it focus (opened), or only the first (moved). */
        takeAsk: (key: string): 'focus' | 'scroll' | null => {
            const box = boxes.get(key);
            if (!box) return null;
            const { ask } = box;
            box.ask = null;
            return ask;
        },
        viewOf: (key: string): string => boxes.get(key)?.view ?? '',
    };
};

/** The app's one store. */
export const pageBoxes = createPageBoxes();
