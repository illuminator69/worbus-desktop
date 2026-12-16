/** B-319: how long a found Settings row stays marked, ms. */
export const FOUND_MARK_MS = 1700;

interface Markable {
    removeAttribute: (name: string) => void;
    setAttribute: (name: string, value: string) => void;
}

/**
 * Marks a found row and unmarks it after `ms`. Returns the cancel: the unmount calls it, so the timer
 * never fires on a row that is gone (and the mark is taken off at once).
 */
export const markFound = (
    row: Markable,
    ms: number = FOUND_MARK_MS,
    timers: {
        clear: (id: unknown) => void;
        set: (fn: () => void, ms: number) => unknown;
    } = { clear: (id) => clearTimeout(id as number), set: (fn, n) => setTimeout(fn, n) },
): (() => void) => {
    row.setAttribute('data-settings-found', '');
    const id = timers.set(() => row.removeAttribute('data-settings-found'), ms);
    return () => {
        timers.clear(id);
        row.removeAttribute('data-settings-found');
    };
};
