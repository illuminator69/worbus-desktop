import type { Half } from './search-model.ts';

/**
 * One rule for every search source: an answer belongs to the query it was asked for. The library and
 * the two MusicBrainz lookups answer at different speeds, so an answer that comes back after the user
 * typed on is for an old query and is dropped, never drawn under the new one.
 */

export const normaliseQuery = (q: string): string => q.trim().toLowerCase();

export const acceptAnswer = (current: string, answeredFor: string): boolean =>
    normaliseQuery(current) === normaliseQuery(answeredFor);

/**
 * The terms typed since the field was last clear. A clear ends the search: the set restarts, so the
 * next word never inherits the earlier word's rows.
 */
export const termsSinceClear = (prev: ReadonlySet<string>, typed: string): Set<string> => {
    const next = normaliseQuery(typed);
    if (next === '') return new Set();
    return new Set(prev).add(next);
};

/** Whether the previous answer (asked for `previousAnswerTerm`) may stand in while the new one loads. */
export const mayKeepRows = (terms: ReadonlySet<string>, previousAnswerTerm: string): boolean =>
    terms.has(normaliseQuery(previousAnswerTerm));

/**
 * One outside half (MusicBrainz artists or albums) from the answer of its query. The answer belongs to
 * `outsideTerm`; while the typed text has moved on, it is `looking`, never the old answer.
 */
export const outsideHalf = <T>(args: {
    /** `retrying`: Retry was pressed and its answer is not in yet; the half is looking, not failed. */
    answer: { data: T[] | undefined; isError: boolean; retrying?: boolean };
    on: boolean;
    outsideTerm: string;
    typed: string;
    wants: boolean;
}): Half<T> => {
    const { answer, on, outsideTerm, typed, wants } = args;
    if (!wants) return { state: 'idle' };
    if (!on || !acceptAnswer(typed, outsideTerm)) return { state: 'looking' };
    if (answer.retrying) return { state: 'looking' };
    if (answer.isError) return { state: 'failed' };
    if (answer.data) return { items: answer.data, state: 'done' };
    return { state: 'looking' };
};
