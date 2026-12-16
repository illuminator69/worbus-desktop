/**
 * Why the player moved to the index a report names (B-391, contract C3, PROTOCOL §5.3 `moveCause`).
 *
 * `"user"`: next, previous, a row tapped, a media-session or headset control. `"end"`: the track
 * ended and the player moved on by itself. `"error"`: the player could not play the track and moved
 * on by itself. A move the hub ordered (`do:load`, `do:jump`) carries none, and neither does one
 * the app cannot tell. The cause is sticky per index: every report at that index carries it, and
 * the next index change forgets it.
 *
 * Pure: no store, no clock but the one passed in; the harness runs it under `node --test`.
 */

export type MoveCause = 'end' | 'error' | 'user';

export interface MoveCauseTracker {
    /** The cause for a report at `index`, or undefined when unknown, ordered, or another index. */
    causeFor(index: number): MoveCause | undefined;
    /** The queue was replaced or cleared: a pending note explained a move in the old queue. An order stays. */
    drop(): void;
    /** Called when the playing index changes: binds what was noted to it and forgets the note. */
    moved(index: number): void;
    /**
     * Say why the NEXT index change happens. The last word before the change wins, except that
     * nothing overwrites `ordered()` until the change has happened (or `settle()` is called).
     */
    note(cause: MoveCause): void;
    /** The hub ordered the next change (`do:load`, `do:jump`): it will carry no cause. */
    ordered(): void;
    /** The hub's directive has ended: an order that moved nothing no longer shadows a later note. */
    settle(): void;
}

/** A note that no index change followed within this long is stale (Next at the end of a queue). */
export const NOTE_TTL_MS = 3000;
/** An order is held through a load's own wait; `settle()` normally ends it sooner. */
export const ORDERED_TTL_MS = 15_000;

export const createMoveCauseTracker = (now: () => number = Date.now): MoveCauseTracker => {
    let noted: undefined | { at: number; cause: MoveCause };
    let orderedAt: number | undefined;
    let bound: undefined | { cause: MoveCause | undefined; index: number };

    const isOrdered = (): boolean => orderedAt !== undefined && now() - orderedAt <= ORDERED_TTL_MS;

    return {
        causeFor: (index) => (bound && bound.index === index ? bound.cause : undefined),
        drop: () => {
            noted = undefined;
        },
        moved: (index) => {
            const ordered = isOrdered();
            const fresh = noted && now() - noted.at <= NOTE_TTL_MS ? noted.cause : undefined;
            bound = { cause: ordered ? undefined : fresh, index };
            noted = undefined;
            orderedAt = undefined;
        },
        note: (cause) => {
            if (isOrdered()) return;
            noted = { at: now(), cause };
        },
        ordered: () => {
            noted = undefined;
            orderedAt = now();
        },
        settle: () => {
            orderedAt = undefined;
        },
    };
};

/** The one tracker the store, the engine and the hub hook share. */
export const moveCauseTracker: MoveCauseTracker = createMoveCauseTracker();

/**
 * A report frame with its `moveCause`, when the tracker knows one for the report's own index. The
 * overrides come last, so a caller can still say something else; `ended` (the whole queue
 * finished) is not a move and carries none.
 */
export const withMoveCause = <T extends { index: number }>(
    frame: T,
    tracker: MoveCauseTracker,
    overrides?: Record<string, unknown>,
): Record<string, unknown> & T => {
    const cause = overrides?.ended ? undefined : tracker.causeFor(frame.index);
    return { ...frame, ...(cause ? { moveCause: cause } : {}), ...overrides } as Record<
        string,
        unknown
    > &
        T;
};
