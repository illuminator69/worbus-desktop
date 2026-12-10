import { useSyncExternalStore } from 'react';

import { isInsideSearch } from '/@/renderer/features/search/model/search-focus';

const listeners = new Set<() => void>();
let focused = false;
let attached = false;

const update = () => {
    const next = isInsideSearch(document.activeElement);
    if (next !== focused) {
        focused = next;
        listeners.forEach((l) => l());
    }
};

const attach = () => {
    if (attached) return;
    attached = true;
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', () => setTimeout(update, 0));
};

const subscribe = (cb: () => void) => {
    attach();
    listeners.add(cb);
    return () => listeners.delete(cb);
};

/** True while focus is inside the top bar's search field or its quick panel. */
export const useSearchFocused = (): boolean =>
    useSyncExternalStore(
        subscribe,
        () => focused,
        () => false,
    );
