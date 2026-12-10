/**
 * One rule for every search source: an answer belongs to the query it was asked for. The library and
 * the two MusicBrainz lookups answer at different speeds, so an answer that comes back after the user
 * typed on is for an old query and is dropped, never drawn under the new one.
 */

export const normaliseQuery = (q: string): string => q.trim().toLowerCase();

export const acceptAnswer = (current: string, answeredFor: string): boolean =>
    normaliseQuery(current) === normaliseQuery(answeredFor);
