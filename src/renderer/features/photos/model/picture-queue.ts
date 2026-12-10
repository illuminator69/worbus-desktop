/**
 * The batching behind artist photos: which names to ask Deezer's lookup for, in what batches.
 * Pure over injected pieces (a fetch, a cache, a clock, a timer), so the harness can run it.
 *
 * - names are wanted by what is on screen (`want` on mount, `unwant` on unmount), never a whole list;
 * - a batch is at most `BATCH` names, at most `IN_FLIGHT` batches run at once;
 * - a name is asked once per expiry: an answer (a URL or `""`, "looked, none") is cached;
 * - a `partial` answer leaves names out; those stay wanted and go in the next batch;
 * - `ok: false` with status 404 (an older hub or lb-bot has no such route) is "unsupported" for the
 *   session: stop asking. Any other failure (502/503/504, a timeout, the network) keeps the names
 *   wanted and waits: 30 s, doubling, at most 10 minutes, back to 30 s after an answer.
 */

export const BATCH = 20;
export const IN_FLIGHT = 2;
export const EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;
export const CACHE_MAX = 5000;
export const BACKOFF_FIRST_MS = 30_000;
export const BACKOFF_MAX_MS = 10 * 60_000;

export interface CacheEntry {
    at: number;
    url: string;
}

export type PictureAnswer =
    | { ok: false; status: number }
    | { ok: true; partial: boolean; pictures: Record<string, string> };

export type PictureCache = Record<string, CacheEntry>;

/** The cache with the expired entries dropped and the oldest dropped past `CACHE_MAX`. */
export const prunedCache = (cache: PictureCache, now: number): PictureCache => {
    const live = Object.entries(cache).filter(([, e]) => now - e.at < EXPIRY_MS);
    live.sort((a, b) => b[1].at - a[1].at);
    return Object.fromEntries(live.slice(0, CACHE_MAX));
};

export const isFresh = (cache: PictureCache, name: string, now: number): boolean => {
    const e = cache[name];
    return !!e && now - e.at < EXPIRY_MS;
};

export interface QueueDeps {
    fetch: (names: string[]) => Promise<PictureAnswer>;
    getCache: () => PictureCache;
    now: () => number;
    /** Run `fn` soon (a short debounce, so a screenful of mounts is one batch), or after `delayMs`. */
    schedule: (fn: () => void, delayMs?: number) => void;
    setEntries: (entries: Record<string, string>, at: number) => void;
}

export const createPictureQueue = (deps: QueueDeps) => {
    const wanted = new Set<string>();
    // Surfaces wanting each name: two rows for one artist, one unmounting, still want it.
    const holders = new Map<string, number>();
    const inFlight = new Set<string>();
    let running = 0;
    let unsupported = false;
    let scheduled = false;
    let failures = 0;
    let retryAt = 0;

    const pump = () => {
        scheduled = false;
        if (unsupported) return;
        if (deps.now() < retryAt) {
            kick(retryAt - deps.now());
            return;
        }
        while (running < IN_FLIGHT) {
            const now = deps.now();
            const cache = deps.getCache();
            const names: string[] = [];
            for (const name of wanted) {
                if (inFlight.has(name)) continue;
                if (isFresh(cache, name, now)) {
                    wanted.delete(name);
                    continue;
                }
                names.push(name);
                if (names.length >= BATCH) break;
            }
            if (names.length === 0) return;
            for (const n of names) inFlight.add(n);
            running++;
            void deps
                .fetch(names)
                .catch((): PictureAnswer => ({ ok: false, status: 0 }))
                .then((answer) => {
                    running--;
                    for (const n of names) inFlight.delete(n);
                    if (!answer.ok) {
                        if (answer.status === 404) {
                            unsupported = true;
                            wanted.clear();
                            return;
                        }
                        // The names stay wanted; ask again after the backoff.
                        // A second batch failing in the same window does not double it again.
                        if (deps.now() >= retryAt) {
                            const wait = Math.min(BACKOFF_FIRST_MS * 2 ** failures, BACKOFF_MAX_MS);
                            failures++;
                            retryAt = deps.now() + wait;
                        }
                        kick(retryAt - deps.now());
                        return;
                    }
                    failures = 0;
                    retryAt = 0;
                    const got: Record<string, string> = {};
                    for (const n of names) {
                        if (n in answer.pictures) {
                            got[n] = answer.pictures[n] ?? '';
                            wanted.delete(n);
                        }
                    }
                    // A name a partial answer left out stays wanted; a complete answer that omits
                    // one is not asked again either (it is recorded as "looked, none").
                    if (!answer.partial) {
                        for (const n of names) {
                            if (!(n in got)) {
                                got[n] = '';
                                wanted.delete(n);
                            }
                        }
                    }
                    deps.setEntries(got, deps.now());
                    kick();
                });
        }
    };

    const kick = (delayMs?: number) => {
        if (scheduled || unsupported) return;
        scheduled = true;
        deps.schedule(pump, delayMs);
    };

    return {
        isUnsupported: () => unsupported,
        unwant: (name: string) => {
            const n = name.trim();
            const left = (holders.get(n) ?? 1) - 1;
            if (left > 0) holders.set(n, left);
            else holders.delete(n);
            if (left <= 0 && !inFlight.has(n)) wanted.delete(n);
        },
        want: (name: string) => {
            const n = name.trim();
            if (!n || unsupported || isFresh(deps.getCache(), n, deps.now())) return;
            holders.set(n, (holders.get(n) ?? 0) + 1);
            wanted.add(n);
            kick();
        },
    };
};
