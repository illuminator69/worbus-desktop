import type { LbBotClipAudio } from '/@/shared/types/lbbot-types';

/**
 * Clips (stage B): main's read of `GET /lb/clip/audio`, pure over a fetch `Response` and tested by
 * `clip-audio-read.harness.ts`. The main client fetches (the bearer stays in main) and hands the
 * response here.
 *
 * - A status other than 2xx is that status alone: 404/400 are "no clip", the rest an outage.
 * - Over `CLIP_MAX_BYTES`, declared or read, is `tooLarge` ("This clip couldn't be played").
 * - A body that ends short of its Content-Length, or breaks off, arrived in part: `truncated` (Ruling 8).
 * - A body that stalls until the fetch's timeout aborts it is the server not answering, status 0:
 *   "Couldn't check for a clip", and Play clips stops there (review Q3).
 */

/** A clip is about half a megabyte (30 s at 128 kbps); anything over this is not one. */
export const CLIP_MAX_BYTES = 2 * 1024 * 1024;

const isAbort = (error: unknown) =>
    !!error &&
    typeof error === 'object' &&
    ((error as { name?: unknown }).name === 'TimeoutError' ||
        (error as { name?: unknown }).name === 'AbortError');

export const readClipAudio = async (
    res: Response,
    cap: number = CLIP_MAX_BYTES,
): Promise<LbBotClipAudio> => {
    if (!res.ok || !res.body) {
        await res.body?.cancel().catch(() => undefined);
        return { ok: false, status: res.ok ? 0 : res.status };
    }
    const declared = Number(res.headers.get('content-length'));
    const expected = Number.isFinite(declared) && declared > 0 ? declared : null;
    if (expected !== null && expected > cap) {
        await res.body.cancel().catch(() => undefined);
        return { ok: false, status: res.status, tooLarge: true };
    }
    const chunks: Uint8Array[] = [];
    let received = 0;
    const reader = res.body.getReader();
    try {
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            received += value.byteLength;
            if (received > cap) {
                await reader.cancel().catch(() => undefined);
                return { ok: false, status: res.status, tooLarge: true };
            }
            chunks.push(value);
        }
    } catch (error) {
        if (isAbort(error)) return { ok: false, status: 0 };
        // The headers said 200 and the body broke off: a clip that arrived in part.
        return { ok: false, status: res.status, truncated: true };
    }
    if (expected !== null && received < expected) {
        return { ok: false, status: res.status, truncated: true };
    }
    const bytes = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return {
        bytes,
        mime: (res.headers.get('content-type') ?? '').split(';')[0].trim() || 'audio/mpeg',
        ok: true,
        status: res.status,
    };
};
