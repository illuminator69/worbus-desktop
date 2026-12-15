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
 * The term a search carries between keystrokes: the normalised typed text, and nothing once the field
 * is clear. A clear ends the search, so the next word starts without the earlier word's rows
 * (`carried` is the term before this change; it is kept for the call's readability and not read).
 */
export const carriedTerm = (_carried: string, typed: string): string => normaliseQuery(typed);

/**
 * One outside half (MusicBrainz artists or albums) from the answer of its query. The answer belongs to
 * `outsideTerm`; while the typed text has moved on, it is `looking`, never the old answer.
 */
export const outsideHalf = <T>(args: {
    answer: { data: T[] | undefined; isError: boolean };
    on: boolean;
    outsideTerm: string;
    typed: string;
    wants: boolean;
}): Half<T> => {
    const { answer, on, outsideTerm, typed, wants } = args;
    if (!wants) return { state: 'idle' };
    if (!on || !acceptAnswer(typed, outsideTerm)) return { state: 'looking' };
    if (answer.isError) return { state: 'failed' };
    if (answer.data) return { items: answer.data, state: 'done' };
    return { state: 'looking' };
};
