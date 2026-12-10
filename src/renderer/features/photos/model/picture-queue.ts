/**
 * The batching behind artist photos: which names to ask Deezer's lookup for, in what batches.
 * Pure over injected pieces (a fetch, a cache, a clock, a timer), so the harness can run it.
 *
 * - names are wanted by what is on screen (`want` on mount, `unwant` on unmount), never a whole list;
 * - a batch is at most `BATCH` names, at most `IN_FLIGHT` batches run at once;
 * - a name is asked once per expiry: an answer (a URL or `""`, "looked, none") is cached;
 * - a `partial` answer leaves names out; those stay wanted and go in the next batch;
 * - `ok: false` (an older hub or lb-bot, or a failure) is "unsupported" for the session: stop asking.
 */

export const BATCH = 20;
export const IN_FLIGHT = 2;
export const EXPIRY_MS = 7 * 24 * 60 * 60 * 1000;
export const CACHE_MAX = 5000;

export interface CacheEntry {
    at: number;
    url: string;
}

export type PictureAnswer =
    | { ok: false }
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
    /** Run `fn` soon (a short debounce, so a screenful of mounts is one batch). */
    schedule: (fn: () => void) => void;
    setEntries: (entries: Record<string, string>, at: number) => void;
}

export const createPictureQueue = (deps: QueueDeps) => {
    const wanted = new Set<string>();
    const inFlight = new Set<string>();
    let running = 0;
    let unsupported = false;
    let scheduled = false;

    const pump = () => {
        scheduled = false;
        if (unsupported) return;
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
                .catch((): PictureAnswer => ({ ok: false }))
                .then((answer) => {
                    running--;
                    for (const n of names) inFlight.delete(n);
                    if (!answer.ok) {
                        unsupported = true;
                        wanted.clear();
                        return;
                    }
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

    const kick = () => {
        if (scheduled || unsupported) return;
        scheduled = true;
        deps.schedule(pump);
    };

    return {
        isUnsupported: () => unsupported,
        unwant: (name: string) => {
            if (!inFlight.has(name)) wanted.delete(name);
        },
        want: (name: string) => {
            const n = name.trim();
            if (!n || unsupported || isFresh(deps.getCache(), n, deps.now())) return;
            wanted.add(n);
            kick();
        },
    };
};
