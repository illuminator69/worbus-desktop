import type { LbBotActivityRequest } from '../../../../shared/utils/lbbot-activity.ts';
import type { LedgerRow } from '../stores/active-fills.store.ts';

import { needsYou } from '../../sidebar/utils/sidebar-groups.ts';
import { ids } from './need-you.ts';

/**
 * Activity's chips (the ledger's filters), pure so a harness can count them against the sidebar
 * badge. All are predicates over what the ledger already carries, `outcome` and `settled`, so none
 * of this is new vocabulary and nothing here polls.
 */
export type LedgerFilter = 'all' | 'done' | 'failed' | 'needsYou' | 'running';

export const LEDGER_MATCHES: Record<
    LedgerFilter,
    (row: { outcome: string; settled: boolean }) => boolean
> = {
    all: () => true,
    done: (row) => row.settled && row.outcome === 'done',
    // Everything that ended in something other than success, cancellations and
    // "stopped tracking this one" included: the question the chip answers is
    // "what didn't I get", not "what errored".
    failed: (row) => row.settled && row.outcome !== 'done',
    // B-406 review L2: the sidebar badge's own set (failed, or waiting for a pick), so the badge's
    // number is a chip's number.
    needsYou,
    running: (row) => !row.settled,
};

// B-406: the chips count downloads, and All says so (the owner read "All (6)" against a badge of
// 41 that was mostly lb-bot's imports and folders).
export const FILTER_LABEL: Record<LedgerFilter, string> = {
    all: 'All downloads',
    done: 'In your library',
    failed: "Didn't land",
    needsYou: 'Need you',
    running: 'In flight',
};

export const FILTER_ORDER: LedgerFilter[] = ['all', 'needsYou', 'running', 'failed', 'done'];

/** The ledger's states of a fill in flight (`_album_fill_view`). */
const LIVE = new Set(['downloading', 'placed', 'placing', 'queued', 'searching']);

/**
 * B-439: the ledger the chips filter. For a request both this device and lb-bot know (joined by
 * release, group or release group), lb-bot's state wins when its row is the NEWER state of it (and, for a row
 * this device still runs, only when lb-bot has settled it: the Cancel button stays), as
 * in Need you (`need-you.ts`): a request lb-bot lists as verified is not "Didn't land" because this
 * device still holds an old failure. This device's row keeps its key and buttons and takes lb-bot's
 * state, words and failure. Rows lb-bot does not list, and every row while its list is unread
 * (`null`: an older lb-bot, a non-admin, a failed read), stay as this device holds them.
 */
export const withServerState = <R extends LedgerRow>(
    rows: readonly R[],
    activity: null | readonly LbBotActivityRequest[],
): R[] => {
    if (!activity || activity.length === 0) return [...rows];
    const listed = new Map<string, LbBotActivityRequest>();
    for (const req of activity) {
        for (const id of ids(req)) {
            const held = listed.get(id);
            if (!held || req.updatedAt > held.updatedAt) listed.set(id, req);
        }
    }
    return rows.map((row) => {
        let theirs: LbBotActivityRequest | undefined;
        for (const id of ids(row)) {
            const req = listed.get(id);
            if (req && (!theirs || req.updatedAt > theirs.updatedAt)) theirs = req;
        }
        if (!theirs || theirs.updatedAt * 1000 <= row.sortAt) return row;
        const live = LIVE.has(theirs.state);
        // Review C-1: a row this device is still running keeps its own state and its Cancel button
        // against a live lb-bot row (lb-bot's `updatedAt` is later than the row's start time almost
        // always); lb-bot replaces it only once lb-bot has settled the request.
        if (!row.settled && live) return row;
        const outcome =
            theirs.state === 'verified'
                ? 'done'
                : theirs.state === 'failed' || theirs.state === 'needs_match'
                  ? 'failed'
                  : theirs.state === 'cancelled'
                    ? 'cancelled'
                    : live
                      ? 'running'
                      : null;
        if (!outcome) return row;
        return {
            ...row,
            cancellable: false,
            failureKind: theirs.failureKind as R['failureKind'],
            outcome,
            reason: theirs.reason,
            retryable: theirs.retryable,
            retryAt: 0,
            settled: !live,
            sortAt: theirs.updatedAt * 1000,
            state: theirs.state,
        };
    });
};

/**
 * B-465: Activity's chip and the wishlist's declined fold live in the URL's search params
 * (`show`, `declined`), so a remount (the layout swaps at the narrow breakpoint) reads them back
 * instead of resetting to All. Still not persisted across a restart (see the page's note): a
 * fresh visit to the page has no params. A default is not written; an unknown value is the default.
 */
export type DownloadsSection = 'wishlist' | LedgerFilter;

const SECTIONS: readonly DownloadsSection[] = [...FILTER_ORDER, 'wishlist'];

export const readSection = (
    params: { get(name: string): null | string },
    fallback: DownloadsSection = 'all',
): DownloadsSection => SECTIONS.find((id) => id === params.get('show')) ?? fallback;

export const writeSection = (
    current: URLSearchParams,
    section: DownloadsSection,
    fallback: DownloadsSection = 'all',
): URLSearchParams => {
    const next = new URLSearchParams(current);
    if (section === fallback) next.delete('show');
    else next.set('show', section);
    return next;
};

export const readDeclinedOpen = (params: { get(name: string): null | string }): boolean =>
    params.get('declined') === '1';

export const writeDeclinedOpen = (current: URLSearchParams, open: boolean): URLSearchParams => {
    const next = new URLSearchParams(current);
    if (open) next.set('declined', '1');
    else next.delete('declined');
    return next;
};
