/**
 * Cover verify M1 (owner report 2026-11-22): the covers that failed lately, so a tile that comes
 * back shows the empty-art icon at once, with no tint and no request.
 *
 * B-412 chose "a failed cover is asked again on the next mount" so a passing error recovers; this
 * bounds it. Only what `fetchImage` calls final is kept: a `definite` failure (a 4xx other than 408
 * and 429, a 501 or 505, or a body that is not an image) for `FAILURE_MEMORY_MS`, an `exhausted` empty-answer
 * schedule for `EXHAUSTED_MEMORY_MS`. A transient answer (a 5xx, a 429, a timeout, a network error)
 * or an abort is never kept: the next mount asks again, as before. Keyed like the memory cache
 * (`cacheKey || url`); a cover changed from inside the app is forgotten with it (`forgetItems`).
 */
export const FAILURE_MEMORY_MS = 30 * 60_000;
export const EXHAUSTED_MEMORY_MS = 5 * 60_000;
export const FAILURE_MEMORY_MAX_KEYS = 2000;

export type RememberedFailure = 'definite' | 'exhausted';

export class ImageFailureMemory {
    private readonly idOf: (key: string) => string;
    /** Per key, until when it is failed; in Map order, the oldest remembered first. */
    private readonly until = new Map<string, number>();

    constructor(options: { idOf?: (key: string) => string } = {}) {
        this.idOf = options.idOf ?? ((key) => key);
    }

    failed(key: string, now = Date.now()): boolean {
        const until = this.until.get(key);
        if (until === undefined) return false;
        if (now < until) return true;
        this.until.delete(key);
        return false;
    }

    /** The items' covers changed (B-428): every size of each is asked again. */
    forgetItems(ids: Iterable<string>) {
        const wanted = new Set(ids);
        for (const key of [...this.until.keys()]) {
            if (wanted.has(this.idOf(key))) this.until.delete(key);
        }
    }

    remember(key: string, kind: RememberedFailure, now = Date.now()) {
        this.until.delete(key);
        this.until.set(key, now + (kind === 'definite' ? FAILURE_MEMORY_MS : EXHAUSTED_MEMORY_MS));
        while (this.until.size > FAILURE_MEMORY_MAX_KEYS) {
            this.until.delete(this.until.keys().next().value!);
        }
    }

    size() {
        return this.until.size;
    }
}
