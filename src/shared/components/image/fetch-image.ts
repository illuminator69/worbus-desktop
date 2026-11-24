import { isImageBody } from './shown-stack.ts';

/**
 * B-412: an image's bytes, or a rejection.
 *
 * Why a cover can come back as `200` with nothing in it (Navidrome 0.64.2, read): the songs of one
 * disc share one resized-cover cache entry; the first request writes it while the others read it
 * as it is written, and when the writer's request is cancelled the entry closes empty, so every
 * reader of that wave gets an empty 200. So:
 * - **A sent request is never cancelled.** The caller's abort rejects its promise at once, but the
 *   request runs to its end (and its bytes are dropped), so it cannot empty other songs' covers.
 *   A request still waiting for a slot is dropped without being sent.
 * - **At most `MAX_IN_FLIGHT` cover requests per server at once**, so one page does not open a
 *   burst of them (the waves above are what a burst makes). A freed slot goes to a re-ask, then
 *   to a row that has waited a second, then to the rows that came on screen last (B-546).
 * - **An empty 200, a 429 or a 5xx is asked again** after `delaysMs`, past the HTTP cache
 *   (`cache: 'reload'`, so the empty answer Chromium stored is not handed back). A non-image
 *   document under 200 (a Subsonic error), a 501 or 505, and any other status fail at once. Only
 *   Navidrome's empty `getCoverArt` gets the whole schedule; the rest `SHORT_REASKS` (review L1).
 * - **Re-asks to one server go one at a time** (`MAX_REASKS_IN_FLIGHT`). The rows a burst emptied
 *   used to re-ask together, at the same moments: one more wave on the same shared entry, the
 *   condition that emptied them (B-415: asked together, empty; asked one at a time, the JPEG).
 * - **The wait grows** (1, 2, 4, 8, 16, then 30 s): a cover is asked again until it gets an image or
 *   a real error, for about two minutes (9 asks), then it is a failure. The re-walk of
 *   `a96a9de17` lost two rows to the old three asks in ~4 s.
 * - **Every cover ends** (review M1): a re-ask unanswered after `REASK_TIMEOUT_MS` is cancelled
 *   (it is not a working writer of the shared entry by then) and counts as one more empty answer;
 *   a row that goes away gives the lane back at once; and the whole cover, waiting for the lane
 *   included, has `GIVE_UP_AFTER_MS`, after which it is a failure (the empty-art icon). One stalled
 *   re-ask used to hold the lane for good and leave every other emptied row on that server loading.
 * - **A remount joins the schedule** (cover verify M3, with `options.key`): a row that goes away
 *   stops its cover's schedule but keeps its progress, and the next mount (or a second row of the
 *   same cover) waits for the next ask instead of starting again from the first (or asks at once,
 *   if that ask is due); a cover is asked at most its schedule's count, however often and however
 *   far apart its rows remount (B-547: the count ends the schedule, not a window), then it is
 *   `exhausted`.
 * - **How final a failure is** (cover verify M1, `ImageFetchError.kind`) tells the failure memory
 *   what to keep: `definite` 30 min, `exhausted` 5 min, `transient` (and an abort) nothing.
 */
export const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000];
/** A re-ask with no answer after this is cancelled and counts as empty (review M1). */
export const REASK_TIMEOUT_MS = 20_000;
/** A cover with no image after this, its waits and lane waiting included, is a failure. */
export const GIVE_UP_AFTER_MS = 150_000;
/**
 * Review L1: re-asks for any other transient answer (a 5xx or 429, an empty 200 from a host that is
 * not a Subsonic cover endpoint): 4 asks in about 7 s, as a host that is rate limiting or has no
 * art for the item will not answer differently in two minutes, and its re-asks would queue in the
 * server's one lane ahead of real recoveries. The whole schedule is for B-415's case alone.
 */
export const SHORT_REASKS = 3;
const MAX_IN_FLIGHT = 4;

/** Navidrome's (Subsonic's) cover endpoint, under any base path: B-415's burst-emptied entry. */
const isSubsonicCover = (url: string) => {
    try {
        return /\/rest\/getCoverArt(\.view)?$/.test(new URL(url).pathname);
    } catch {
        return false;
    }
};

/** A 5xx that says the server will not do this at all (Not Implemented, Version Not Supported). */
const DEFINITIVE_5XX = new Set([501, 505]);
const MAX_REASKS_IN_FLIGHT = 1;

/**
 * Cover verify M1: how final a failure is, for the failure memory. `definite`: the server's answer
 * about this cover (a 4xx other than 401, 403, 408 and 429, a 501 or 505 (`DEFINITIVE_5XX`, review
 * 4), a body that is not an image, unless it is a Subsonic refusal). `exhausted`: an empty-answer
 * schedule ran out of asks. `transient`: anything else (another 5xx, a 429, a 408, a timeout, and
 * B-550's refused sign-in: a 401, a 403 or a Subsonic error other than "not found"), never
 * remembered. A network error or an abort is not an `ImageFetchError` at all, and is not remembered
 * either.
 */
export type FailureKind = 'definite' | 'exhausted' | 'transient';

export class ImageFetchError extends Error {
    readonly kind: FailureKind;
    constructor(message: string, kind: FailureKind) {
        super(message);
        this.kind = kind;
    }
}

export class NotAnImage extends ImageFetchError {
    constructor(message: string, kind: FailureKind = 'definite') {
        super(message, kind);
    }
}

/**
 * A 4xx the server means about this cover (not 401 or 403, which are about the sign-in (B-550), not
 * 408 Request Timeout, not 429 Too Many Requests), or a 5xx that says it will not do this at all
 * (review 4: final for the re-asks, so final for the memory too).
 */
const definiteStatus = (status: number) =>
    (status >= 400 &&
        status < 500 &&
        status !== 401 &&
        status !== 403 &&
        status !== 408 &&
        status !== 429) ||
    DEFINITIVE_5XX.has(status);

/** Subsonic's "data not found": the one failed answer that is about the cover itself. */
const SUBSONIC_NOT_FOUND = 70;
/** A Subsonic error is a few hundred bytes; a larger document is not read. */
const MAX_SUBSONIC_ERROR_BYTES = 4096;

/**
 * B-550: whether a 200 that is not an image is a Subsonic error about something other than the
 * cover (a refused or missing login, a server error). Navidrome answers a refused `getCoverArt`
 * this way, and the failure key holds no credentials, so remembering it would keep the cover blank
 * after the login is fixed.
 */
const isSubsonicRefusal = async (blob: Blob, type: string) => {
    if (blob.size > MAX_SUBSONIC_ERROR_BYTES || !/xml|json/i.test(type)) return false;
    try {
        const text = await blob.text();
        if (!text.includes('subsonic-response')) return false;
        if (!/\bstatus["']?\s*[=:]\s*["']failed["']/.test(text)) return false;
        const code = text.match(/\bcode["']?\s*[=:]\s*["']?(\d+)/)?.[1];
        return Number(code) !== SUBSONIC_NOT_FOUND;
    } catch {
        return false;
    }
};

const abortError = (signal: AbortSignal) =>
    signal.reason instanceof Error ? signal.reason : new DOMException('Aborted', 'AbortError');

/** Rejects when `signal` aborts; never settles otherwise. */
const whenAborted = (signal: AbortSignal | null | undefined) =>
    new Promise<never>((_, reject) => {
        if (!signal) return;
        if (signal.aborted) reject(abortError(signal));
        else signal.addEventListener('abort', () => reject(abortError(signal)), { once: true });
    });

const sleep = (ms: number, signal: AbortSignal | null | undefined) =>
    Promise.race([new Promise<void>((resolve) => setTimeout(resolve, ms)), whenAborted(signal)]);

type Pool = Map<string, { active: number; burst: { at: number; id: number }; waiting: Waiter[] }>;
/** A waiter for a slot: when it was queued, its burst, and whether it is a re-ask. */
type Waiter = { at: number; burst: number; reask: boolean; take: () => void };

/**
 * B-546 review: waiters queued within this span of a burst's first one are one burst (the rows
 * one scroll step or one page render mounts).
 */
export const BURST_MS = 50;
/**
 * B-546 review: a first ask that has waited this long goes before newer ones. A fast scroll's rows
 * leave at ~300 ms, so they never reach it; a row that stays (a player bar cover, the side queue
 * while the page scrolls) waits at most this plus one answer.
 */
export const LONG_WAIT_MS = 1000;

/**
 * Per server (URL origin): the requests in flight and the ones waiting for a slot. A freed slot
 * goes, in this order, to (`nextWaiter`):
 * 1. a re-ask, first come first served (it holds the server's one re-ask lane while it waits; a
 *    cover in its empty-answer schedule otherwise ran out its budget behind a fast scroll and was
 *    remembered `exhausted`);
 * 2. a first ask that has waited `LONG_WAIT_MS`, oldest first;
 * 3. otherwise the newest burst, oldest first within it. B-546: in a fast scroll the oldest
 *    waiters are the rows about to leave (an abort takes a gone row out), and serving them first
 *    sent each row's ask ~260 ms after it mounted, as it left (measured: rows mounted ~300 ms, an
 *    answer ~150 ms), so rows stayed tinted while on screen; the newest burst first asks ~50 ms
 *    after mount, and a page that opens many covers at once still fills top-down. While rows pass
 *    faster than 4 slots answer, some are still passed unasked whatever the order, and load for
 *    the first time on the way back.
 */
const servers: Pool = new Map();
/**
 * Per server: the re-asks in flight (each also holds one of the server's slots). First come, first
 * served: a re-ask goes back in at its every turn, so newest-first would let the covers re-asking
 * often hold off one that waits, past its budget.
 */
const reasks: Pool = new Map();

const slotFor = (pool: Pool, origin: string) => {
    let server = pool.get(origin);
    if (!server) {
        server = { active: 0, burst: { at: -Infinity, id: 0 }, waiting: [] };
        pool.set(origin, server);
    }
    return server;
};

/**
 * The slot order's clock (re-review N2): monotonic, so a wall-clock jump (NTP, a resume from
 * suspend) cannot regroup the bursts or age every waiter at once.
 */
const slotClock = () => performance.now();

/** The index of the waiter a freed server slot goes to (`servers`' order); `waiting` is in queue order. */
const nextWaiter = (waiting: Waiter[], now: number) => {
    const reask = waiting.findIndex((w) => w.reask);
    if (reask >= 0) return reask;
    if (now - waiting[0].at >= LONG_WAIT_MS) return 0;
    const newest = waiting[waiting.length - 1].burst;
    return waiting.findIndex((w) => w.burst === newest);
};

/**
 * A slot to send in; rejects (and gives up its place) if the caller aborts while it waits. A freed
 * slot goes to the oldest waiter, or with `turn` by `servers`' order (`nextWaiter`, B-546).
 */
const acquire = (
    pool: Pool,
    limit: number,
    origin: string,
    signal: AbortSignal | null | undefined,
    turn?: { reask: boolean },
) =>
    new Promise<() => void>((resolve, reject) => {
        const server = slotFor(pool, origin);
        let released = false;
        const release = () => {
            if (released) return;
            released = true;
            server.active -= 1;
            if (server.waiting.length === 0) return;
            const i = turn ? nextWaiter(server.waiting, slotClock()) : 0;
            server.waiting.splice(i, 1)[0].take();
        };
        const take = () => {
            server.active += 1;
            resolve(release);
        };
        if (signal?.aborted) return reject(abortError(signal));
        if (server.active < limit) return take();
        const now = slotClock();
        if (now - server.burst.at > BURST_MS) server.burst = { at: now, id: server.burst.id + 1 };
        const waiter: Waiter = {
            at: now,
            burst: server.burst.id,
            reask: turn?.reask ?? false,
            take: () => {
                signal?.removeEventListener('abort', onAbort);
                take();
            },
        };
        const onAbort = () => {
            server.waiting = server.waiting.filter((w) => w !== waiter);
            reject(abortError(signal!));
        };
        signal?.addEventListener('abort', onAbort, { once: true });
        server.waiting.push(waiter);
    });

type Answer = {
    blob: Blob | null;
    ok: boolean;
    /** B-550: a Subsonic error that is not about this cover (`isSubsonicRefusal`). */
    refused?: boolean;
    status: number;
    timedOut?: boolean;
    type: string;
};

const isImage = (answer: Answer) =>
    answer.ok && !!answer.blob && answer.blob.size > 0 && isImageBody(answer.type);

/** The server's own "no" about this cover: a 4xx it means, or a body that is not an image. */
const isDefinite = (answer: Answer) =>
    (!answer.ok && definiteStatus(answer.status)) ||
    (answer.ok &&
        !answer.refused &&
        !!answer.blob &&
        answer.blob.size > 0 &&
        !isImageBody(answer.type));

/**
 * One request, sent in a slot and run to its end whatever the caller does; `timeoutMs` (a re-ask's,
 * or the budget for a first ask) is the one thing that cancels it.
 */
const ask = async (
    request: { credentials?: RequestCredentials; headers?: HeadersInit; url: string },
    init: Omit<RequestInit, 'signal'>,
    reload: boolean,
    signal: AbortSignal,
    timeoutMs: number,
    hooks: {
        onLate?: (blob: Blob) => void;
        /** Review 2: an empty 200 that arrived after the caller aborted, and when it was sent. */
        onLateEmpty?: (sentAt: number) => void;
        onLateFailure?: () => void;
        /** Re-review 2: a transient answer (or none: a network error) after the caller aborted. */
        onLateTransient?: () => void;
        /** M3: the request is being sent now. */
        onSend?: () => void;
    } = {},
): Promise<Answer> => {
    const { onLate, onLateEmpty, onLateFailure, onLateTransient, onSend } = hooks;
    let sentAt = 0;
    const origin = new URL(request.url).origin;
    // A re-ask waits for the server's re-ask lane first, then for one of its slots.
    const releaseLane = reload ? await acquire(reasks, MAX_REASKS_IN_FLIGHT, origin, signal) : null;
    let releaseSlot: () => void;
    try {
        releaseSlot = await acquire(servers, MAX_IN_FLIGHT, origin, signal, { reask: reload });
    } catch (error) {
        releaseLane?.();
        throw error;
    }
    // Review M1: a row that goes away (or a cover past its budget) gives the lane back now; its
    // request runs on in its slot until it ends or times out.
    const onGone = () => releaseLane?.();
    signal.addEventListener('abort', onGone, { once: true });
    const release = () => {
        signal.removeEventListener('abort', onGone);
        releaseSlot();
        releaseLane?.();
    };
    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), timeoutMs);
    const sent = (async (): Promise<Answer> => {
        try {
            sentAt = Date.now();
            onSend?.();
            const response = await fetch(request.url, {
                ...init,
                ...(reload ? { cache: 'reload' as RequestCache } : {}),
                credentials: request.credentials,
                headers: request.headers,
                signal: timeout.signal,
            });
            const blob = response.ok ? await response.blob() : null;
            const type = blob?.type || response.headers.get('content-type') || '';
            const refused =
                !!blob &&
                blob.size > 0 &&
                !isImageBody(type) &&
                (await isSubsonicRefusal(blob, type));
            return { blob, ok: response.ok, refused, status: response.status, type };
        } catch (error) {
            if (timeout.signal.aborted)
                return { blob: null, ok: false, status: 0, timedOut: true, type: '' };
            throw error;
        } finally {
            clearTimeout(timer);
            release();
        }
    })();
    // The caller may stop waiting; the request itself is not cancelled.
    sent.catch(() => {});
    // Review L3: an image that arrives after the caller stopped waiting is handed on, not dropped;
    // cover verify M1: so is a definite failure (a tile that scrolled away within the ~1.6 s of a
    // missing thumbnail's redirects would otherwise ask again on its next visit).
    if (onLate || onLateEmpty || onLateFailure || onLateTransient) {
        void sent.then(
            (answer) => {
                if (!signal.aborted) return;
                if (isImage(answer)) onLate?.(answer.blob!);
                else if (isDefinite(answer)) onLateFailure?.();
                else if (answer.ok && !answer.blob?.size) onLateEmpty?.(sentAt);
                else onLateTransient?.();
            },
            () => {
                if (signal.aborted) onLateTransient?.();
            },
        );
    }
    return Promise.race([sent, whenAborted(signal)]);
};

type FetchInit = RequestInit & { priority?: 'auto' | 'high' | 'low' };
type FetchOptions = {
    budgetMs?: number;
    delaysMs?: number[];
    /**
     * Cover verify M3: the cover's identity (the memory cache's key). With it, the cover's
     * empty-answer schedule outlives its caller: a caller that comes back joins it (below).
     */
    key?: string;
    /** Cover verify M1: a definite failure that arrived after the caller aborted. */
    onLateFailure?: () => void;
    /** Review L3: an image that arrived after the caller aborted (the request ran on). */
    onLateImage?: (blob: Blob) => void;
    reaskTimeoutMs?: number;
    /**
     * Re-review 4: whether this cover was forgotten since the call began (`forgottenSince`). Its
     * answers are then the old cover's, and write no progress. Per key: another cover's forget
     * does not touch this one's schedule.
     */
    stale?: () => boolean;
};
type ImageRequestLike = { credentials?: RequestCredentials; headers?: HeadersInit; url: string };

/**
 * Cover verify M3: an empty-answer schedule's progress, per cover key. The row's abort used to end
 * the schedule and the next mount started it again from its first ask, so a row scrolled past every
 * second asked every second. Kept from the first empty answer until an image, a failure, the
 * schedule running out (`exhausted`, which the failure memory keeps), a forget of the key, or
 * `SCHEDULE_IDLE_MS` with no caller asking for it. B-547 (ruling 13): not its window. A row
 * scrolled past now and then waits for the next ask each time, so the 9 asks took longer than the
 * cover's budget; the window ended, the count started again, and `exhausted` was never written
 * (12 asks in 166 s on the walk, the tint every pass). The count is bounded by asks, not time.
 * Bounded in size: idle entries are dropped when the map grows past `MAX_SCHEDULES`.
 */
type Landed = 'definite' | 'empty' | 'image' | 'transient';
type Progress = {
    asks: number;
    /** Review 3: what an ask answered after its caller left (`wake` tells a run waiting for it). */
    landed?: Landed;
    lastAskAt: number;
    /** When a caller last asked for this cover (B-547: idle for `SCHEDULE_IDLE_MS`, it goes). */
    usedAt: number;
    wake?: () => void;
};
const schedules = new Map<string, Progress>();
const MAX_SCHEDULES = 500;
/** B-547 (ruling 13): a schedule nothing has asked for in this long starts afresh. */
export const SCHEDULE_IDLE_MS = 10 * 60_000;
/** Per key, the schedule running now and how many callers wait on it. */
const running = new Map<
    string,
    { callers: number; result: Promise<Blob>; settled: boolean; stop: AbortController }
>();

/**
 * Review 1 (B-428): the covers of these keys changed. Their schedules' progress goes, and a running
 * schedule is left to its current callers: a new caller starts its own (with its own `init`, so
 * B-428's revalidating `no-cache`), asked at once.
 */
export const forgetSchedules = (match: (key: string) => boolean) => {
    for (const key of [...schedules.keys()]) if (match(key)) schedules.delete(key);
    for (const key of [...running.keys()]) if (match(key)) running.delete(key);
};

const keepProgress = (key: string, progress: Progress) => {
    schedules.set(key, progress);
    if (schedules.size <= MAX_SCHEDULES) return;
    const now = Date.now();
    for (const [k, p] of schedules) if (now - p.usedAt >= SCHEDULE_IDLE_MS) schedules.delete(k);
};

/**
 * A cover's image. With `options.key` (M3), callers of one cover share one schedule: a second row
 * of the same cover, or a remount while it runs, waits on it instead of starting another; the
 * schedule stops (keeping its progress) only when its last caller goes, and the next caller resumes
 * it at its next ask, never sooner than the schedule's delay after the last one.
 */
export const fetchImage = async (
    request: ImageRequestLike,
    init: FetchInit,
    options: FetchOptions = {},
): Promise<Blob> => {
    const { key } = options;
    if (!key) return runSchedule(request, init, options);
    const { signal: callerSignal, ...rest } = init;
    if (callerSignal?.aborted) throw abortError(callerSignal);
    let current = running.get(key);
    if (!current) {
        const stop = new AbortController();
        const created = {
            callers: 0,
            result: runSchedule(request, { ...rest, signal: stop.signal }, options),
            settled: false,
            stop,
        };
        const done = () => {
            created.settled = true;
            if (running.get(key) === created) running.delete(key);
        };
        created.result.then(done, done);
        running.set(key, created);
        current = created;
    }
    const joined = current;
    joined.callers += 1;
    try {
        return await Promise.race([joined.result, whenAborted(callerSignal)]);
    } finally {
        joined.callers -= 1;
        if (joined.callers === 0 && !joined.settled) {
            joined.stop.abort();
            if (running.get(key) === joined) running.delete(key);
        }
    }
};

const runSchedule = async (
    request: ImageRequestLike,
    init: FetchInit,
    options: FetchOptions,
): Promise<Blob> => {
    const delays = options.delaysMs ?? RETRY_DELAYS_MS;
    const budgetMs = options.budgetMs ?? GIVE_UP_AFTER_MS;
    const reaskTimeoutMs = options.reaskTimeoutMs ?? REASK_TIMEOUT_MS;
    const { key } = options;
    const { signal: callerSignal, ...rest } = init;
    const coverEndpoint = isSubsonicCover(request.url);
    // M3: a schedule a caller left, resumed within its window.
    let progress = key ? schedules.get(key) : undefined;
    if (progress && Date.now() - progress.usedAt >= SCHEDULE_IDLE_MS) {
        schedules.delete(key!);
        progress = undefined;
    }
    if (progress) progress.usedAt = Date.now();
    const end = () => {
        if (key && schedules.get(key) === progress) schedules.delete(key);
    };
    const landed = (what: Landed, asked: number) => {
        if (!progress) return;
        // An empty or transient answer counts only for the latest ask (an image or a definite
        // failure always does, and ends the schedule).
        const final = what === 'image' || what === 'definite';
        if (!final && progress.asks !== asked + 1) return;
        progress.landed = what;
        if (final) end();
        progress.wake?.();
    };
    // Review M1: the cover's budget, from its first ask; lane and slot waiting count in it.
    const budget = new AbortController();
    const budgetTimer = setTimeout(
        () => budget.abort(new Error(`No image within ${budgetMs} ms`)),
        budgetMs,
    );
    const signal = callerSignal ? AbortSignal.any([callerSignal, budget.signal]) : budget.signal;
    /**
     * A resume's wait (review 3, re-review 1): until `until`, or until a late answer of the kind in
     * `stops` lands for this schedule (an image the left row's ask brought, say).
     */
    const waitFor = async (p: Progress, until: number, stops: readonly Landed[]) => {
        while (!(p.landed && stops.includes(p.landed))) {
            const left = until - Date.now();
            if (left <= 0) return;
            await Promise.race([
                sleep(left, signal),
                new Promise<void>((resolve) => (p.wake = resolve)),
            ]);
        }
    };
    // M1: whether the last answer was an empty 200 (the cover's budget ending then is `exhausted`).
    let lastEmpty = !!progress;
    let attempt = progress?.asks ?? 0;
    let sentAt = 0;
    try {
        if (progress) {
            const asksAgain = coverEndpoint ? delays.length : Math.min(SHORT_REASKS, delays.length);
            if (attempt > asksAgain) {
                // Its last ask went out before its caller left. Review 3: its answer may still be
                // the image; wait for it (at most a re-ask's timeout from its send), never a 10th ask.
                const spent = progress;
                await waitFor(spent, spent.lastAskAt + reaskTimeoutMs, [
                    'definite',
                    'empty',
                    'image',
                    'transient',
                ]);
                end();
                // The image is in memory by now (`loadCachedImage` takes it): nothing to remember.
                if (spent.landed === 'image')
                    throw new ImageFetchError('The image arrived after its row left', 'transient');
                if (spent.landed === 'definite')
                    throw new ImageFetchError('The last ask failed after its row left', 'definite');
                // Re-review 2: a 5xx, 429, timeout or network error last is not "ran out".
                if (spent.landed === 'transient')
                    throw new ImageFetchError('The last ask failed for now', 'transient');
                throw new ImageFetchError(`No image after ${attempt} asks (empty)`, 'exhausted');
            }
            // Re-review 1: the left row's ask may still bring the image (or a final failure) while
            // this one waits for its next ask; it ends the wait, as on the spent path.
            const resumed = progress;
            await waitFor(resumed, resumed.lastAskAt + delays[attempt - 1], ['definite', 'image']);
            if (resumed.landed === 'image')
                throw new ImageFetchError('The image arrived after its row left', 'transient');
            if (resumed.landed === 'definite')
                throw new ImageFetchError('An ask failed after its row left', 'definite');
        }
        for (; ; attempt += 1) {
            const asked = attempt;
            const answer = await ask(
                request,
                rest,
                attempt > 0,
                signal,
                attempt > 0 ? reaskTimeoutMs : budgetMs,
                {
                    // Review 3: a late image or definite failure ends this run's schedule, so a
                    // cover later evicted is asked afresh (not resumed as spent).
                    onLate: (blob) => {
                        options.onLateImage?.(blob); // kept first, then a waiting run is woken
                        landed('image', asked);
                    },
                    // Review 2: an empty first answer that lands after its row left still starts
                    // the count, so the remount after it waits instead of asking afresh.
                    onLateEmpty: key
                        ? (at) => {
                              if (progress) return landed('empty', asked);
                              if (schedules.has(key) || options.stale?.()) return;
                              keepProgress(key, {
                                  asks: asked + 1,
                                  lastAskAt: at,
                                  usedAt: at,
                              });
                          }
                        : undefined,
                    onLateFailure: () => {
                        options.onLateFailure?.();
                        landed('definite', asked);
                    },
                    onLateTransient: () => landed('transient', asked),
                    onSend: () => {
                        sentAt = Date.now();
                        if (!progress) return;
                        progress.asks = attempt + 1;
                        progress.lastAskAt = sentAt;
                        progress.usedAt = sentAt;
                        progress.landed = undefined;
                    },
                },
            );
            const transient =
                answer.status === 429 ||
                (answer.status >= 500 && !DEFINITIVE_5XX.has(answer.status)) ||
                !!answer.timedOut;
            if (!answer.ok && !transient) {
                throw new ImageFetchError(
                    `Failed to load image: ${answer.status}`,
                    definiteStatus(answer.status) ? 'definite' : 'transient',
                );
            }
            if (answer.blob && answer.blob.size > 0 && isImageBody(answer.type)) {
                end();
                return answer.blob;
            }
            // A document under 200 (a Subsonic error) is the server's answer, not a hiccup: it is
            // not asked again now. B-550: a refusal is not about the cover, so it is not remembered.
            if (answer.blob && answer.blob.size > 0)
                throw new NotAnImage(
                    `Not an image: ${answer.type}`,
                    answer.refused ? 'transient' : 'definite',
                );
            lastEmpty = answer.ok;
            // M3: the first empty answer starts the schedule's progress (a 5xx alone does not, so
            // it is asked at once on the next mount, as before).
            if (key && answer.ok && !progress && !options.stale?.()) {
                progress = { asks: attempt + 1, lastAskAt: sentAt, usedAt: sentAt };
                keepProgress(key, progress);
            }
            // Review L1: the whole schedule only for an empty (or unanswered) Subsonic cover.
            const burstEmptied = (answer.ok || answer.timedOut) && coverEndpoint;
            const asksAgain = burstEmptied ? delays.length : Math.min(SHORT_REASKS, delays.length);
            if (attempt >= asksAgain) {
                throw new ImageFetchError(
                    `No image after ${attempt + 1} answers (${answer.status}, empty)`,
                    answer.ok ? 'exhausted' : 'transient',
                );
            }
            await sleep(delays[attempt], signal);
        }
    } catch (error) {
        // M3: only its caller leaving keeps the schedule (an image returned above ends it too).
        if (!callerSignal?.aborted) end();
        // The cover's budget ran out (not its caller): exhausted if the server last answered empty.
        if (budget.signal.aborted && !callerSignal?.aborted && error === budget.signal.reason) {
            throw new ImageFetchError(
                (error as Error).message,
                lastEmpty ? 'exhausted' : 'transient',
            );
        }
        throw error;
    } finally {
        clearTimeout(budgetTimer);
    }
};
