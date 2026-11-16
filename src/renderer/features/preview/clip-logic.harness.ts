import assert from 'node:assert/strict';
import test from 'node:test';

import type { LbBotClip, LbBotClipAudio, LbBotResult } from '../../../shared/types/lbbot-types.ts';

import { clipOffered, clipOutcome, durationMsOf, findOutcome } from './clip-logic.ts';

/**
 * Clips stage B, Task D1: what one tap's two answers mean, and when the control is a clip at all.
 *
 *     node --test src/renderer/features/preview/clip-logic.harness.ts
 */

const clip: LbBotClip = {
    album: 'OK Computer',
    artist: 'Radiohead',
    found: true,
    id: 'dz:138539981',
    mime: 'audio/mpeg',
    seconds: 30,
    source: 'deezer',
    title: 'Karma Police',
};

const found: LbBotResult<LbBotClip> = { data: clip, error: '', ok: true, status: 200 };
const notFound: LbBotResult<LbBotClip> = {
    data: { ...clip, found: false, id: '' },
    error: '',
    ok: true,
    status: 200,
};
const findFailed = (status: number): LbBotResult<LbBotClip> => ({
    data: null,
    error: 'x',
    ok: false,
    status,
});

const bytes = new Uint8Array([0xff, 0xfb, 0x90, 0x00]);
const audioOk: LbBotClipAudio = { bytes, mime: 'audio/mpeg', ok: true, status: 200 };
const audioFailed = (status: number, extra: Partial<LbBotClipAudio> = {}): LbBotClipAudio => ({
    ok: false,
    status,
    ...extra,
});

test('a find that found a clip asks for its audio; the audio decides', () => {
    assert.equal(findOutcome(found), 'fetch');
    assert.equal(clipOutcome(found, audioOk), 'play');
});

test('found: false is no clip of this track, and no audio is asked for', () => {
    assert.equal(findOutcome(notFound), 'none');
    assert.equal(clipOutcome(notFound, null), 'none');
});

test('a 404 find is an lb-bot without the route: no clips on this server', () => {
    assert.equal(findOutcome(findFailed(404)), 'noClipsHere');
});

test('a 502, a transport failure or any other refusal on the find is "couldn\'t check"', () => {
    for (const status of [0, 401, 409, 500, 502, 503]) {
        assert.equal(findOutcome(findFailed(status)), 'couldNotCheck', `find ${status}`);
    }
});

test('a 400 find (no artist or title) is no clip, not an outage', () => {
    assert.equal(findOutcome(findFailed(400)), 'none');
});

test('a 400 or 404 on the audio is no clip; a 502 or no answer is "couldn\'t check"', () => {
    assert.equal(clipOutcome(found, audioFailed(404)), 'none');
    assert.equal(clipOutcome(found, audioFailed(400)), 'none');
    assert.equal(clipOutcome(found, audioFailed(502)), 'couldNotCheck');
    assert.equal(clipOutcome(found, audioFailed(0)), 'couldNotCheck');
    assert.equal(clipOutcome(found, audioFailed(503)), 'couldNotCheck');
});

test('an audio body short of what was sent, or over the cap, is a clip that could not be played', () => {
    assert.equal(clipOutcome(found, audioFailed(200, { truncated: true })), 'failed');
    assert.equal(clipOutcome(found, audioFailed(200, { tooLarge: true })), 'failed');
    // A 200 that carried no bytes at all.
    assert.equal(clipOutcome(found, { ok: true, status: 200 }), 'failed');
    assert.equal(clipOutcome(found, { bytes: new Uint8Array(), ok: true, status: 200 }), 'failed');
});

test('a find that found nothing ignores whatever audio answer is passed', () => {
    assert.equal(clipOutcome(notFound, audioOk), 'none');
    assert.equal(clipOutcome(findFailed(502), audioOk), 'couldNotCheck');
    assert.equal(clipOutcome(findFailed(404), audioOk), 'noClipsHere');
});

test('found with no audio answer yet is not a play', () => {
    assert.equal(clipOutcome(found, null), 'couldNotCheck');
});

const routes = { audioRoute: true, findRoute: true, fullPreview: false, noClipsHere: false };

test('the clip is offered when both routes are announced and no find said 404', () => {
    assert.equal(clipOffered(routes), true);
});

test('the full-length preview wins over a clip', () => {
    assert.equal(clipOffered({ ...routes, fullPreview: true }), false);
});

test('either route missing means no clip', () => {
    assert.equal(clipOffered({ ...routes, findRoute: false }), false);
    assert.equal(clipOffered({ ...routes, audioRoute: false }), false);
});

test('after a 404 find the clip is not offered for the rest of the session', () => {
    assert.equal(clipOffered({ ...routes, noClipsHere: true }), false);
});

test('durationMsOf: whole milliseconds from MusicBrainz seconds, nothing for no length', () => {
    assert.equal(durationMsOf({ durationSeconds: 264 }), 264_000);
    assert.equal(durationMsOf({ durationSeconds: 264.4567 }), 264_457);
    assert.equal(durationMsOf({}), undefined);
    assert.equal(durationMsOf({ durationSeconds: 0 }), undefined);
    assert.equal(durationMsOf({ durationSeconds: -3 }), undefined);
    assert.equal(durationMsOf({ durationSeconds: Number.NaN }), undefined);
});
