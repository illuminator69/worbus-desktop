/**
 * The web engine's delayed retry (B-413): at most one pending retry per audio element, dropped when
 * the player unmounts or the element gets another source. Without that the timer fired into an
 * unmounted player (or the next track) and called `load()` and `play()` on it.
 *
 * Pure: the timer functions come in, so the harness drives it with a fake clock.
 */

export interface RetryTimer {
    /** Drop the pending retry, if any. Safe to call twice. */
    cancel(): void;
    pending(): boolean;
    /** Run `run` after `ms`; a retry already pending is replaced, never doubled. */
    schedule(run: () => void, ms: number): void;
}

export interface TimerFns<Id> {
    clearTimeout: (id: Id) => void;
    setTimeout: (run: () => void, ms: number) => Id;
}

export const createRetryTimer = <Id = ReturnType<typeof setTimeout>>(
    timers: TimerFns<Id> = {
        clearTimeout: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
        setTimeout: (run, ms) => setTimeout(run, ms) as unknown as Id,
    },
): RetryTimer => {
    let id: Id | undefined;
    let armed = false;
    const cancel = () => {
        if (armed) timers.clearTimeout(id as Id);
        armed = false;
        id = undefined;
    };
    return {
        cancel,
        pending: () => armed,
        schedule: (run, ms) => {
            cancel();
            armed = true;
            id = timers.setTimeout(() => {
                armed = false;
                id = undefined;
                run();
            }, ms);
        },
    };
};
