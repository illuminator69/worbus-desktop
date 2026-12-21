/**
 * Jobs lb-bot runs in the background, kept outside the component that started them: a box closed or
 * a page left mid-job neither ends the job nor loses its end, and a box that opens again shows it.
 * One store per kind of job. Pure (no imports), so `page-jobs.harness.ts` runs it.
 */

export interface PageJob<K extends string, S> {
    ended: boolean;
    kind: K;
    /** lb-bot's id for the row the job works on: what makes two asks the same job. */
    rowId: string;
    /** The last thing the poll said, null before the first. */
    state: null | S;
}

export const createPageJobs = <K extends string, S>() => {
    const jobs = new Map<string, PageJob<K, S>>();
    const listeners = new Set<() => void>();
    const emit = () => {
        for (const listener of listeners) listener();
    };
    return {
        /** False while that row is already followed, under any page's id: one runner per row. */
        begin: (id: string, job: PageJob<K, S>): boolean => {
            for (const other of jobs.values()) {
                if (other.rowId === job.rowId && !other.ended) return false;
            }
            jobs.set(id, job);
            emit();
            return true;
        },
        clear: (id: string) => {
            if (jobs.delete(id)) emit();
        },
        get: (id: string): null | PageJob<K, S> => jobs.get(id) ?? null,
        /** The page's id changed under a running job (a retagged album gets a new one). */
        move: (from: string, to: string) => {
            const job = jobs.get(from);
            if (!job || from === to) return;
            jobs.delete(from);
            jobs.set(to, job);
            emit();
        },
        subscribe: (listener: () => void) => {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        update: (rowId: string, state: S, ended: boolean) => {
            for (const [id, job] of jobs) {
                if (job.rowId !== rowId) continue;
                jobs.set(id, { ...job, ended, state });
                emit();
                return;
            }
        },
    };
};
