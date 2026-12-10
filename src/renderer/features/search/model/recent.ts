import { normaliseQuery } from './query-keyed.ts';

export const RECENT_KEPT = 20;
export const RECENT_SHOWN = 4;

export const pushRecent = (list: string[], q: string): string[] => {
    const n = normaliseQuery(q);
    if (!n) return list;
    return [n, ...list.filter((x) => normaliseQuery(x) !== n)].slice(0, RECENT_KEPT);
};

export const removeRecent = (list: string[], q: string): string[] => {
    const n = normaliseQuery(q);
    return list.filter((x) => normaliseQuery(x) !== n);
};
