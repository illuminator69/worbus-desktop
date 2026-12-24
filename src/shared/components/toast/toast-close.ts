/** Long enough to read the message and reach its button. */
export const ACTION_CLOSE_MS = 8000;
const CLOSE_MS = 4000;

/** When a message closes by itself: the caller's own time, else eight seconds with a button, else four. */
export const closeAfter = (
    autoClose: boolean | number | undefined,
    hasAction: boolean,
): false | number => {
    if (autoClose === false) return false;
    if (typeof autoClose === 'number') return autoClose;
    return hasAction ? ACTION_CLOSE_MS : CLOSE_MS;
};

export type Holder = 'focus' | 'pointer';

/**
 * A message's clock. It stands while the pointer or the focus is on the message, and begins again when
 * both have left. Mantine's own is not used: on opening it starts two timers and can stop only one, so
 * a message held by either still closed. Stopped, it is closed for good.
 */
export const createCloseClock = (ms: false | number, close: () => void) => {
    const holders = new Set<Holder>();
    let closed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const start = () => {
        clearTimeout(timer);
        if (ms !== false && !closed && holders.size === 0) timer = setTimeout(close, ms);
    };
    return {
        hold: (by: Holder) => {
            holders.add(by);
            clearTimeout(timer);
        },
        release: (by: Holder) => {
            if (holders.delete(by)) start();
        },
        start,
        stop: () => {
            closed = true;
            clearTimeout(timer);
        },
    };
};
