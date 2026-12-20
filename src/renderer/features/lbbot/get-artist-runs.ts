/**
 * Discovery stage 2 fix round: "Get this artist" runs, kept outside the dialog so closing it
 * mid-run neither ends the run nor loses its sentence, a reopen shows the running run, and one run
 * at a time across the app (the hub has four proxy slots). Pure (no imports), so
 * `get-artist-runs.harness.ts` runs it.
 */

export interface GetArtistRun {
    done: number;
    /** The closing sentence, null while the run is going. */
    result: null | string;
    total: number;
}

export const createRunStore = () => {
    const runs = new Map<string, GetArtistRun>();
    const labels = new Map<string, string>();
    const listeners = new Set<() => void>();
    const emit = () => {
        for (const listener of listeners) listener();
    };
    const running = () => [...runs.values()].some((run) => run.result === null);
    return {
        /** A run is going somewhere: no other may start. */
        busy: running,
        /** B-501: whose run is going (the label it started with, '' if none), null when none is. */
        busyLabel: (): null | string => {
            for (const [key, run] of runs) if (run.result === null) return labels.get(key) ?? '';
            return null;
        },
        clearIfDone: (key: string) => {
            if (runs.get(key)?.result == null) return;
            runs.delete(key);
            labels.delete(key);
            emit();
        },
        finish: (key: string, result: string) => {
            const run = runs.get(key);
            if (!run) return;
            runs.set(key, { done: run.total, result, total: run.total });
            emit();
        },
        get: (key: string): GetArtistRun | null => runs.get(key) ?? null,
        progress: (key: string, done: number, total: number) => {
            const run = runs.get(key);
            if (!run || run.result !== null) return;
            runs.set(key, { done, result: null, total });
            emit();
        },
        /** False while any run is going: no overlapping runs. */
        start: (key: string, total: number, label?: string): boolean => {
            if (running()) return false;
            if (label) labels.set(key, label);
            runs.set(key, { done: 0, result: null, total });
            emit();
            return true;
        },
        subscribe: (listener: () => void) => {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
    };
};

/** The app's one store. */
export const getArtistRuns = createRunStore();

/**
 * B-502: where focus goes when the dialog closes, Escape mid-run included: back to the control that
 * opened it, when that control is still on the page. Mantine's own return left it on the app shell.
 */
export const focusBack = (opener: null | { focus: () => void; isConnected: boolean }): boolean => {
    if (!opener || !opener.isConnected) return false;
    opener.focus();
    return true;
};

/** B-501: the waiting sentence's key; a run started with no artist name has a sentence without one. */
export const waitForKey = (label: null | string): string =>
    label ? 'naviConnect.getArtist.waitFor' : 'naviConnect.getArtist.waitForUnnamed';
