import assert from 'node:assert/strict';
import test from 'node:test';

import { CLIP_MAX_BYTES, readClipAudio } from './clip-audio-read.ts';

/**
 * Clips fix round (review Q3, Q4): main's read of `/lb/clip/audio`, as a pure function over a fetch
 * Response, so the cap, the Content-Length check and a stall are pinned without Electron.
 *
 *     node --test src/shared/utils/clip-audio-read.harness.ts
 */

const mpeg = { 'content-type': 'audio/mpeg' };

/** A body that sends `parts`, then ends, or errors with `error`. */
const stream = (parts: Uint8Array[], error?: unknown) =>
    new ReadableStream<Uint8Array>({
        start(controller) {
            for (const part of parts) controller.enqueue(part);
            if (error) controller.error(error);
            else controller.close();
        },
    });

const bytes = (n: number, fill = 0xff) => new Uint8Array(n).fill(fill);

test('a whole body is the clip, with its type', async () => {
    const res = new Response(bytes(1000), { headers: { ...mpeg, 'content-length': '1000' } });
    const out = await readClipAudio(res);
    assert.equal(out.ok, true);
    assert.equal(out.status, 200);
    assert.equal(out.bytes?.length, 1000);
    assert.equal(out.mime, 'audio/mpeg');
});

test('a body sent in parts with no Content-Length is put back together', async () => {
    const res = new Response(stream([bytes(300, 1), bytes(200, 2)]), { headers: mpeg });
    const out = await readClipAudio(res);
    assert.equal(out.ok, true);
    assert.equal(out.bytes?.length, 500);
    assert.equal(out.bytes?.[0], 1);
    assert.equal(out.bytes?.[499], 2);
});

test('a body cut off mid-read is a clip that arrived in part', async () => {
    const res = new Response(stream([bytes(500)], new TypeError('terminated')), {
        headers: { ...mpeg, 'content-length': '1000' },
    });
    const out = await readClipAudio(res);
    assert.deepEqual(out, { ok: false, status: 200, truncated: true });
});

test('a body that ends cleanly short of its Content-Length arrived in part', async () => {
    const res = new Response(stream([bytes(500)]), {
        headers: { ...mpeg, 'content-length': '1000' },
    });
    assert.deepEqual(await readClipAudio(res), { ok: false, status: 200, truncated: true });
});

// A stream that ends (so a missing cap fails the deep-equal rather than hanging, review R1), lazily
// (`highWaterMark: 0`, so nothing is pulled unless the body is read), and a timeout as a backstop.
test('a declared body over the cap is refused before it is read', { timeout: 5000 }, async () => {
    let pulled = false;
    const body = new ReadableStream<Uint8Array>(
        {
            pull(controller) {
                pulled = true;
                controller.enqueue(bytes(10));
                controller.close();
            },
        },
        { highWaterMark: 0 },
    );
    const res = new Response(body, {
        headers: { ...mpeg, 'content-length': String(CLIP_MAX_BYTES + 1) },
    });
    assert.deepEqual(await readClipAudio(res), { ok: false, status: 200, tooLarge: true });
    assert.equal(pulled, false);
});

test('a 200 with no body is the server not answering, status 0 (review R3)', async () => {
    assert.deepEqual(await readClipAudio(new Response(null, { status: 200 })), {
        ok: false,
        status: 0,
    });
});

test('an undeclared body that grows over the cap is cut while it is read', async () => {
    const half = bytes(CLIP_MAX_BYTES / 2 + 1);
    const res = new Response(stream([half, half]), { headers: mpeg });
    assert.deepEqual(await readClipAudio(res), { ok: false, status: 200, tooLarge: true });
});

test('a 404 is no clip, a 502 an outage: the status alone', async () => {
    const notFound = new Response('{"error":"no clip"}', { status: 404 });
    assert.deepEqual(await readClipAudio(notFound), { ok: false, status: 404 });
    const down = new Response('{"error":"Deezer did not answer"}', { status: 502 });
    assert.deepEqual(await readClipAudio(down), { ok: false, status: 502 });
});

test('a body that stalls past the timeout is the server not answering, not a broken clip', async () => {
    for (const name of ['TimeoutError', 'AbortError']) {
        const res = new Response(stream([bytes(100)], new DOMException('stalled', name)), {
            headers: { ...mpeg, 'content-length': '1000' },
        });
        assert.deepEqual(await readClipAudio(res), { ok: false, status: 0 }, name);
    }
});

test('a 200 with no type is read as MP3; parameters are dropped', async () => {
    const plain = new Response(bytes(10));
    plain.headers.delete('content-type');
    assert.equal((await readClipAudio(plain)).mime, 'audio/mpeg');
    const withParams = new Response(bytes(10), { headers: { 'content-type': 'audio/mpeg; x=1' } });
    assert.equal((await readClipAudio(withParams)).mime, 'audio/mpeg');
});
