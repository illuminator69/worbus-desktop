/**
 * The cast bridge's `report` frame, and the `moveCause` it carries (B-391, contract C3).
 *
 * The bridge advances by itself when the speaker says the track finished, so the report at the
 * new index says `end` (`error` when a failed load led to the skip). It is sticky per index: every
 * report at that index repeats it, and a move the hub ordered (`do:jump`, `do:load`) or a queue
 * adopted from the session clears it. `ended: true` is the whole queue finishing (PROTOCOL §5.3):
 * a stop, not a move, so it carries none.
 *
 * Pure: no electron-log, no socket, so the harness runs it under `node --test`.
 */

/** The cause the bridge bound to the index it moved to. */
export interface BoundCastMove {
    cause: CastMoveCause;
    index: number;
}

export type CastMoveCause = 'end' | 'error';

export const castReportFrame = (
    state: { index: number; isPlaying: boolean; move?: BoundCastMove; positionMs: number },
    extra?: Record<string, unknown>,
): Record<string, unknown> => {
    const cause = state.move && state.move.index === state.index ? state.move.cause : undefined;
    return {
        index: state.index,
        isPlaying: state.isPlaying,
        positionMs: state.positionMs,
        t: 'report',
        ...(cause && !extra?.ended ? { moveCause: cause } : {}),
        ...extra,
    };
};
