import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import type { LbBotClip, LbBotClipAudio, LbBotResult } from '../../../shared/types/lbbot-types.ts';

import { readClipAudio } from '../../../shared/utils/clip-audio-read.ts';
import {
    CLIP_IDLE,
    clipGain,
    clipOffered,
    clipOutcome,
    clipPausesMain,
    type ClipState,
    clipTooShort,
    durationMsOf,
    findOutcome,
    nextClipState,
    playingIdentity,
    resumeAllowed,
} from './clip-logic.ts';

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

// ---------------------------------------------------------------------------
// Task D2: one clip on a row - the state and the main player's hand-off
// ---------------------------------------------------------------------------

const tap = (row: number, mainPlaying = true) => ({ mainPlaying, row, type: 'tap' as const });

/** B-524: a tap, then the clip's bytes arriving (`willPlay`): the step the main player is paused on. */
const willPlay = (state: ClipState, mainPlaying = true) =>
    nextClipState(state, { mainPlaying, token: state.token, type: 'willPlay' });

/** A tap whose clip is found and fetched: loading, the main player paused, `load` kept from the tap. */
const tapPaused = (row: number, mainPlaying = true) => {
    const tapped = nextClipState(CLIP_IDLE, tap(row, mainPlaying));
    return { ...willPlay(tapped.state, mainPlaying), load: tapped.load };
};

/** Run events from a state, returning the last step and every pause/resume asked for on the way. */
const run = (from: ClipState, ...events: Parameters<typeof nextClipState>[1][]) => {
    let state = from;
    let pauses = 0;
    let resumes = 0;
    let step = nextClipState(state, events[0]);
    for (const event of events) {
        step = nextClipState(state, event);
        state = step.state;
        if (step.pauseMain) pauses++;
        if (step.resumeMain) resumes++;
    }
    return { pauses, resumes, state, step };
};

test('a tap while this device plays loads that row and pauses nothing yet (B-524)', () => {
    const step = nextClipState(CLIP_IDLE, tap(3));
    assert.equal(step.state.phase, 'loading');
    assert.equal(step.state.row, 3);
    assert.equal(step.pauseMain, false, 'the find is asked first; the music plays meanwhile');
    assert.equal(step.state.pausedMain, false);
    assert.equal(step.state.pauseOnPlay, true);
    assert.deepEqual(step.load, { row: 3, token: step.state.token });
    assert.equal(step.resumeMain, false);
});

test('the main player is paused once, when a clip is found and its bytes are here (B-524)', () => {
    const tapped = nextClipState(CLIP_IDLE, tap(3));
    const found = willPlay(tapped.state);
    assert.equal(found.pauseMain, true);
    assert.equal(found.state.pausedMain, true);
    assert.equal(found.state.pauseOnPlay, false);
    // a second willPlay (a later row of one run) pauses nothing more
    assert.equal(willPlay(found.state).pauseMain, false);
    // and the end hands the music back
    const ended = nextClipState(found.state, { token: tapped.state.token, type: 'ended' });
    assert.equal(ended.resumeMain, true);
});

test('B-524: "No clip" and "Couldn\'t check" taps send no pause and no play', () => {
    for (const outcome of ['none', 'couldNotCheck', 'noClipsHere', 'failed'] as const) {
        const tapped = nextClipState(CLIP_IDLE, tap(1));
        const answered = nextClipState(tapped.state, {
            outcome,
            token: tapped.state.token,
            type: 'answer',
        });
        assert.equal(tapped.pauseMain, false, outcome);
        assert.equal(answered.pauseMain, false, outcome);
        assert.equal(answered.resumeMain, false, `${outcome}: nothing was paused, nothing resumes`);
        assert.equal(answered.state.pauseOnPlay, false, outcome);
    }
});

test('B-524: the main player paused by the user while the clip loaded is not paused again', () => {
    const tapped = nextClipState(CLIP_IDLE, tap(2));
    const found = willPlay(tapped.state, false);
    assert.equal(found.pauseMain, false);
    assert.equal(found.state.pausedMain, false, 'no pause done, so no resume owed');
    assert.equal(found.state.pauseOnPlay, false);
});

test('B-524: a late willPlay of a dropped tap pauses nothing', () => {
    const first = nextClipState(CLIP_IDLE, tap(1));
    const second = nextClipState(first.state, tap(2));
    const late = nextClipState(second.state, {
        mainPlaying: true,
        token: first.state.token,
        type: 'willPlay',
    });
    assert.equal(late.pauseMain, false);
    assert.equal(late.state, second.state);
});

test('a tap with nothing playing here (paused, or another device active) pauses nothing', () => {
    const step = nextClipState(CLIP_IDLE, tap(3, false));
    assert.equal(step.pauseMain, false);
    assert.equal(step.state.pausedMain, false);
    const ended = run(
        step.state,
        { token: step.state.token, type: 'started' },
        {
            token: step.state.token,
            type: 'ended',
        },
    );
    assert.equal(ended.resumes, 0, 'nothing was paused, so nothing resumes');
});

test('a second tap while the first is still loading wins; the first answer is dropped', () => {
    const first = tapPaused(1);
    const second = nextClipState(first.state, tap(2));
    assert.equal(second.state.row, 2);
    assert.equal(second.state.phase, 'loading');
    assert.notEqual(second.state.token, first.state.token);
    assert.equal(second.pauseMain, false, 'the second takes over the first pause');
    assert.equal(second.resumeMain, false, 'and does not hand the music back in between');
    assert.equal(second.state.pausedMain, true);
    assert.deepEqual(second.load, { row: 2, token: second.state.token });
    // The first row's late answers change nothing.
    for (const late of [
        { outcome: 'none' as const, token: first.state.token, type: 'answer' as const },
        { token: first.state.token, type: 'started' as const },
        { progress: 0.5, token: first.state.token, type: 'progress' as const },
        { token: first.state.token, type: 'ended' as const },
        { token: first.state.token, type: 'decodeFailed' as const },
    ]) {
        const step = nextClipState(second.state, late);
        assert.equal(step.state, second.state, `late ${late.type}`);
        assert.equal(step.resumeMain || step.pauseMain || step.stopAudio || !!step.load, false);
    }
});

test('two taps on two rows, then the clip ends: one pause and one resume in all', () => {
    const first = tapPaused(1);
    const out = run(
        first.state,
        { token: first.state.token, type: 'started' },
        tap(2, false), // the main player reads paused now: the clip paused it
        { token: first.state.token + 1, type: 'started' },
        { token: first.state.token + 1, type: 'ended' },
    );
    assert.equal(out.pauses + (first.pauseMain ? 1 : 0), 1);
    assert.equal(out.resumes, 1);
    assert.equal(out.state.phase, 'idle');
});

test('a tap on another row while one plays stops the playing audio', () => {
    const first = tapPaused(1);
    const playing = nextClipState(first.state, { token: first.state.token, type: 'started' });
    const second = nextClipState(playing.state, tap(4, false));
    assert.equal(second.stopAudio, true);
    assert.equal(second.state.row, 4);
});

test('started, progress and the end: playing with its progress, then the music back', () => {
    const first = tapPaused(0);
    const token = first.state.token;
    const playing = nextClipState(first.state, { token, type: 'started' });
    assert.equal(playing.state.phase, 'playing');
    const half = nextClipState(playing.state, { progress: 0.5, token, type: 'progress' });
    assert.equal(half.state.progress, 0.5);
    const ended = nextClipState(half.state, { token, type: 'ended' });
    assert.equal(ended.state.phase, 'idle');
    assert.equal(ended.state.row, null);
    assert.equal(ended.resumeMain, true);
    assert.equal(ended.state.pausedMain, false);
});

test('progress before the clip started is not shown', () => {
    const first = tapPaused(0);
    const step = nextClipState(first.state, {
        progress: 0.4,
        token: first.state.token,
        type: 'progress',
    });
    assert.equal(step.state.progress, 0);
});

test('a stop, and a second tap on the playing row, both hand the music back', () => {
    const first = tapPaused(2);
    const playing = nextClipState(first.state, { token: first.state.token, type: 'started' });
    for (const event of [{ type: 'stop' as const }, tap(2, false)]) {
        const step = nextClipState(playing.state, event);
        assert.equal(step.state.phase, 'idle', event.type);
        assert.equal(step.stopAudio, true, event.type);
        assert.equal(step.resumeMain, true, event.type);
        assert.equal(step.load, null, event.type);
    }
    // Also while it is still loading (the tap on a spinning row cancels it).
    const cancel = nextClipState(first.state, tap(2, false));
    assert.equal(cancel.state.phase, 'idle');
    assert.equal(cancel.resumeMain, true);
});

test('the main player starting for another reason stops the clip and resumes nothing', () => {
    const first = tapPaused(2);
    for (const from of [
        first.state,
        nextClipState(first.state, { token: first.state.token, type: 'started' }).state,
    ]) {
        const step = nextClipState(from, { type: 'mainStarted' });
        assert.equal(step.state.phase, 'idle', from.phase);
        assert.equal(step.stopAudio, true, from.phase);
        assert.equal(step.resumeMain, false, from.phase);
        assert.equal(step.state.pausedMain, false, from.phase);
    }
});

test('a clip that will not decode says so, and what it paused resumes', () => {
    const first = tapPaused(5);
    const playing = nextClipState(first.state, { token: first.state.token, type: 'started' });
    for (const from of [first.state, playing.state]) {
        const step = nextClipState(from, { token: first.state.token, type: 'decodeFailed' });
        assert.equal(step.state.phase, 'failed', from.phase);
        assert.equal(step.state.row, 5, from.phase);
        assert.equal(step.stopAudio, true, from.phase);
        assert.equal(step.resumeMain, true, from.phase);
    }
});

test("the find's outcomes show on the row and hand the music back", () => {
    const first = tapPaused(1);
    for (const outcome of ['none', 'couldNotCheck', 'failed'] as const) {
        const step = nextClipState(first.state, {
            outcome,
            token: first.state.token,
            type: 'answer',
        });
        assert.equal(step.state.phase, outcome);
        assert.equal(step.state.row, 1);
        assert.equal(step.resumeMain, true, outcome);
    }
    const none = nextClipState(first.state, {
        outcome: 'noClipsHere',
        token: first.state.token,
        type: 'answer',
    });
    assert.equal(
        none.state.phase,
        'idle',
        'no clips on this server: the control goes, the row says nothing',
    );
    assert.equal(none.resumeMain, true);
    const play = nextClipState(first.state, {
        outcome: 'play',
        token: first.state.token,
        type: 'answer',
    });
    assert.equal(play.state, first.state, 'a play answer waits for the element to start');
});

test('a tap on a row that said "couldn\'t check" is the retry', () => {
    const first = tapPaused(1);
    const said = nextClipState(first.state, {
        outcome: 'couldNotCheck',
        token: first.state.token,
        type: 'answer',
    });
    const retry = nextClipState(said.state, tap(1));
    assert.equal(retry.state.phase, 'loading');
    assert.equal(retry.pauseMain, false, 'B-524: the retry pauses once its clip is found');
    assert.equal(retry.state.pauseOnPlay, true);
    assert.ok(retry.load);
});

test('a stop with nothing playing does nothing', () => {
    const step = nextClipState(CLIP_IDLE, { type: 'stop' });
    assert.equal(step.state, CLIP_IDLE);
    assert.equal(step.resumeMain || step.stopAudio, false);
    const main = nextClipState(CLIP_IDLE, { type: 'mainStarted' });
    assert.equal(main.state, CLIP_IDLE);
});

test("clipTooShort (Ruling 8): under 80 % of the find's seconds", () => {
    assert.equal(clipTooShort(1.0, 30), true, 'the first 16 KB plays a second');
    assert.equal(clipTooShort(23.9, 30), true);
    assert.equal(clipTooShort(24, 30), false);
    assert.equal(clipTooShort(29.989, 30), false);
    assert.equal(clipTooShort(Number.NaN, 30), false, 'no length known: not judged');
    assert.equal(clipTooShort(Number.POSITIVE_INFINITY, 30), false);
    assert.equal(clipTooShort(5, 0), false, 'the find gave no length');
});

// ---------------------------------------------------------------------------
// Task D3: "Play clips" - the album's clips in order, one pause for the whole run
// ---------------------------------------------------------------------------

const playAll = (count: number, mainPlaying = true) => ({
    count,
    mainPlaying,
    type: 'playAll' as const,
});

/** Play clips whose first row has a clip: the main player is paused (B-524) and `load` kept. */
const playAllPaused = (count: number, mainPlaying = true) => {
    const started = nextClipState(CLIP_IDLE, playAll(count, mainPlaying));
    return { ...willPlay(started.state, mainPlaying), load: started.load };
};

test('Play clips starts at the first row, and pauses the main player once a clip will play', () => {
    const step = nextClipState(CLIP_IDLE, playAll(4));
    assert.equal(step.state.row, 0);
    assert.equal(step.state.phase, 'loading');
    assert.deepEqual(step.state.walk, { count: 4 });
    assert.equal(step.pauseMain, false, 'B-524: not before a clip is found');
    assert.equal(step.state.pauseOnPlay, true);
    assert.deepEqual(step.load, { row: 0, token: step.state.token });
    assert.equal(willPlay(step.state).pauseMain, true);
});

test('B-524: rows with no clip before the first clip keep the wish to pause, and pause once', () => {
    const start = nextClipState(CLIP_IDLE, playAll(4));
    const skip = nextClipState(start.state, {
        outcome: 'none',
        token: start.state.token,
        type: 'answer',
    });
    assert.equal(skip.pauseMain, false);
    assert.equal(skip.state.pauseOnPlay, true, 'still wants to pause when a clip is found');
    const found = willPlay(skip.state);
    assert.equal(found.pauseMain, true);
    assert.equal(willPlay(found.state).pauseMain, false);
});

test('Play clips on an empty track list does nothing', () => {
    const step = nextClipState(CLIP_IDLE, playAll(0));
    assert.equal(step.state, CLIP_IDLE);
    assert.equal(step.load, null);
});

test('an ended clip moves to the next row without handing the music back in between', () => {
    const start = playAllPaused(3);
    const t0 = start.state.token;
    const played = nextClipState(start.state, { token: t0, type: 'started' });
    const next = nextClipState(played.state, { token: t0, type: 'ended' });
    assert.equal(next.state.row, 1);
    assert.equal(next.state.phase, 'loading');
    assert.equal(next.resumeMain, false);
    assert.equal(next.pauseMain, false);
    assert.equal(next.state.pausedMain, true);
    assert.deepEqual(next.load, { row: 1, token: next.state.token });
    assert.notEqual(next.state.token, t0);
});

test('rows with no clip, or a clip that would not play, are skipped', () => {
    const start = nextClipState(CLIP_IDLE, playAll(4));
    const skip = nextClipState(start.state, {
        outcome: 'none',
        token: start.state.token,
        type: 'answer',
    });
    assert.equal(skip.state.row, 1);
    assert.equal(skip.state.phase, 'loading');
    assert.equal(skip.resumeMain, false);
    const failed = nextClipState(skip.state, {
        outcome: 'failed',
        token: skip.state.token,
        type: 'answer',
    });
    assert.equal(failed.state.row, 2);
    const decode = nextClipState(failed.state, { token: failed.state.token, type: 'decodeFailed' });
    assert.equal(decode.state.row, 3);
    assert.equal(decode.resumeMain, false);
});

test('the walk stops on the first "couldn\'t check": that row says so and the music comes back', () => {
    const start = playAllPaused(5);
    const skip = nextClipState(start.state, {
        outcome: 'none',
        token: start.state.token,
        type: 'answer',
    });
    const stuck = nextClipState(skip.state, {
        outcome: 'couldNotCheck',
        token: skip.state.token,
        type: 'answer',
    });
    assert.equal(stuck.state.phase, 'couldNotCheck');
    assert.equal(stuck.state.row, 1);
    assert.equal(stuck.state.walk, null);
    assert.equal(stuck.resumeMain, true);
    assert.equal(stuck.load, null);
});

test('after the last row the walk ends and the music comes back once', () => {
    let state = playAllPaused(3).state;
    let pauses = 1;
    let resumes = 0;
    for (let i = 0; i < 3; i++) {
        for (const event of [
            { token: state.token, type: 'started' as const },
            { token: state.token, type: 'ended' as const },
        ]) {
            const step = nextClipState(state, event);
            if (step.pauseMain) pauses++;
            if (step.resumeMain) resumes++;
            state = step.state;
        }
    }
    assert.equal(state.phase, 'idle');
    assert.equal(state.walk, null);
    assert.equal(pauses, 1);
    assert.equal(resumes, 1);
});

test('Stop clips, a stop on leaving, ends the walk and gives the music back', () => {
    const start = playAllPaused(3);
    for (const event of [{ type: 'stop' as const }, playAll(3, false)]) {
        const step = nextClipState(start.state, event);
        assert.equal(step.state.phase, 'idle', event.type);
        assert.equal(step.state.walk, null, event.type);
        assert.equal(step.resumeMain, true, event.type);
        assert.equal(step.load, null, event.type);
    }
});

test('the main player starting mid-walk ends it and resumes nothing', () => {
    const start = nextClipState(CLIP_IDLE, playAll(3));
    const step = nextClipState(start.state, { type: 'mainStarted' });
    assert.equal(step.state.walk, null);
    assert.equal(step.resumeMain, false);
});

test('no clips on this server ends the walk', () => {
    const start = playAllPaused(3);
    const step = nextClipState(start.state, {
        outcome: 'noClipsHere',
        token: start.state.token,
        type: 'answer',
    });
    assert.equal(step.state.walk, null);
    assert.equal(step.state.phase, 'idle');
    assert.equal(step.resumeMain, true);
});

test('a tap on a row mid-walk ends the walk and plays that row, keeping the one pause', () => {
    const start = playAllPaused(5);
    const tapped = nextClipState(start.state, tap(3, false));
    assert.equal(tapped.state.walk, null);
    assert.equal(tapped.state.row, 3);
    assert.equal(tapped.state.pausedMain, true);
    assert.equal(tapped.pauseMain, false);
    assert.equal(tapped.resumeMain, false);
    const ended = nextClipState(
        nextClipState(tapped.state, { token: tapped.state.token, type: 'started' }).state,
        { token: tapped.state.token, type: 'ended' },
    );
    assert.equal(ended.state.phase, 'idle', 'a single clip does not walk on');
    assert.equal(ended.resumeMain, true);
});

test('Play clips while a single clip plays takes its pause over', () => {
    const single = tapPaused(2);
    const walk = nextClipState(single.state, playAll(4, false));
    assert.equal(walk.state.row, 0);
    assert.equal(walk.pauseMain, false);
    assert.equal(walk.resumeMain, false);
    assert.equal(walk.stopAudio, true);
    assert.equal(walk.state.pausedMain, true);
});

// ---------------------------------------------------------------------------
// Fix round (review Q1, Q2, Q4)
// ---------------------------------------------------------------------------

/** Q1: the clip gives the music back only to the player it paused, as it left it. */
const paused = { songId: 'q-7' };
const still = { remote: false, songId: 'q-7', status: 'paused' };

test('resumeAllowed: the same song, still paused here, nothing else active', () => {
    assert.equal(resumeAllowed(paused, still), true);
});

test('resumeAllowed: the user or a media key pressed Stop during the clip', () => {
    assert.equal(resumeAllowed(paused, { ...still, status: 'stopped' }), false);
});

test('resumeAllowed: another device cleared the queue (stopped, nothing current)', () => {
    assert.equal(resumeAllowed(paused, { ...still, songId: undefined, status: 'stopped' }), false);
});

test('resumeAllowed: the queue ended', () => {
    assert.equal(resumeAllowed(paused, { ...still, status: 'stopped' }), false);
});

test('resumeAllowed: Next or Previous while paused moved to another song', () => {
    assert.equal(resumeAllowed(paused, { ...still, songId: 'q-8' }), false);
    assert.equal(resumeAllowed(paused, { ...still, songId: 'q-6' }), false);
});

test('resumeAllowed: a queue edit while paused took the paused song away', () => {
    assert.equal(resumeAllowed(paused, { ...still, songId: 'q-9' }), false);
    assert.equal(resumeAllowed(paused, { ...still, songId: undefined }), false);
});

test('resumeAllowed: another device took the session over', () => {
    assert.equal(resumeAllowed(paused, { ...still, remote: true }), false);
});

test('resumeAllowed: already playing again, or nothing was snapshotted', () => {
    assert.equal(resumeAllowed(paused, { ...still, status: 'playing' }), false);
    assert.equal(resumeAllowed({ songId: undefined }, { ...still, songId: undefined }), false);
});

test('Q2: reset on a new track list clears a row outcome', () => {
    const first = tapPaused(4);
    const said = nextClipState(first.state, {
        outcome: 'none',
        token: first.state.token,
        type: 'answer',
    });
    const step = nextClipState(said.state, { type: 'reset' });
    assert.equal(step.state.phase, 'idle');
    assert.equal(step.state.row, null);
    assert.equal(step.resumeMain, false);
    assert.equal(step.stopAudio, false);
});

test('Q2: reset during a clip or a walk stops it and gives the music back, once', () => {
    const walk = playAllPaused(5);
    const playing = nextClipState(walk.state, { token: walk.state.token, type: 'started' });
    const step = nextClipState(playing.state, { type: 'reset' });
    assert.equal(step.state.phase, 'idle');
    assert.equal(step.state.walk, null);
    assert.equal(step.stopAudio, true);
    assert.equal(step.resumeMain, true);
    // A late answer of the old list's clip changes nothing.
    const late = nextClipState(step.state, { token: walk.state.token, type: 'ended' });
    assert.equal(late.state, step.state);
});

test('Q2: reset with nothing to clear does nothing', () => {
    assert.equal(nextClipState(CLIP_IDLE, { type: 'reset' }).state, CLIP_IDLE);
});

test('Q4: both engines signal the end of their fade (Ruling 5)', () => {
    for (const engine of ['web-player.tsx', 'mpv-player.tsx']) {
        const source = readFileSync(
            new URL(`../player/audio-player/${engine}`, import.meta.url),
            'utf8',
        );
        const effect = source.slice(
            source.indexOf('if (was && localPlayerStatus === PlayerStatus.PAUSED)'),
        );
        assert.match(effect.slice(0, 200), /noteEnginePaused\(\)/, engine);
    }
});

// ---------------------------------------------------------------------------
// Residual fix (review R2, R3; ledger Ruling 17)
// ---------------------------------------------------------------------------

/** R2: internet radio plays with the queue left alone (often empty): its stream is what was paused. */
const radioNow = (streamUrl: null | string, songId?: string) =>
    playingIdentity({ radioStreamUrl: streamUrl, songId });

test('playingIdentity: the radio stream while radio is active, else the queue entry', () => {
    assert.equal(radioNow('http://radio.example/a'), 'radio:http://radio.example/a');
    assert.equal(radioNow('http://radio.example/a', 'q-1'), 'radio:http://radio.example/a');
    assert.equal(radioNow(null, 'q-1'), 'queue:q-1');
    assert.equal(radioNow(null), undefined);
});

const onRadio = { songId: radioNow('http://radio.example/a') };

test('R2: radio on an empty queue, still paused on the same stream, resumes', () => {
    assert.equal(
        resumeAllowed(onRadio, {
            remote: false,
            songId: radioNow('http://radio.example/a'),
            status: 'paused',
        }),
        true,
    );
});

test('R2: another stream, radio stopped, or a remote: no resume', () => {
    assert.equal(
        resumeAllowed(onRadio, {
            remote: false,
            songId: radioNow('http://radio.example/b'),
            status: 'paused',
        }),
        false,
        'another station',
    );
    assert.equal(
        resumeAllowed(onRadio, { remote: false, songId: radioNow(null), status: 'stopped' }),
        false,
        'radio stopped, nothing current',
    );
    assert.equal(
        resumeAllowed(onRadio, { remote: false, songId: radioNow(null, 'q-1'), status: 'paused' }),
        false,
        'radio stopped, the queue handed back paused',
    );
    assert.equal(
        resumeAllowed(onRadio, {
            remote: false,
            songId: radioNow('http://radio.example/a'),
            status: 'stopped',
        }),
        false,
        'stopped on the same stream',
    );
    assert.equal(
        resumeAllowed(onRadio, {
            remote: true,
            songId: radioNow('http://radio.example/a'),
            status: 'paused',
        }),
        false,
        'another device took over',
    );
});

test('R3: a 200 with no body leaves the row saying "Couldn\'t check for a clip"', async () => {
    const audio = await readClipAudio(new Response(null, { status: 200 }));
    assert.equal(clipOutcome(found, audio), 'couldNotCheck');
});

// ---------------------------------------------------------------------------
// The owner's answers (ledger Ruling 18): DLNA and jukebox are left alone; mute is honoured
// ---------------------------------------------------------------------------

const here = { engine: 'web', playing: true, remote: false };

test('clipPausesMain: this device playing on the web or mpv engine is paused for a clip', () => {
    assert.equal(clipPausesMain(here), true);
    assert.equal(clipPausesMain({ ...here, engine: 'local' }), true);
});

test('clipPausesMain: DLNA or jukebox playback is left alone (no pause, so no resume, no hub pair)', () => {
    assert.equal(clipPausesMain({ ...here, engine: 'dlna' }), false);
    assert.equal(clipPausesMain({ ...here, engine: 'jukebox' }), false);
});

test('clipPausesMain: nothing playing here, or another device active, pauses nothing', () => {
    assert.equal(clipPausesMain({ ...here, playing: false }), false);
    assert.equal(clipPausesMain({ ...here, remote: true }), false);
});

test("clipGain: the store volume as a linear gain, and the app's mute as the main player has it", () => {
    assert.deepEqual(clipGain({ muted: false, volume: 30 }), { muted: false, volume: 0.3 });
    assert.deepEqual(clipGain({ muted: true, volume: 30 }), { muted: true, volume: 0.3 });
    assert.deepEqual(clipGain({ muted: false, volume: 140 }), { muted: false, volume: 1 });
    assert.deepEqual(clipGain({ muted: false, volume: Number.NaN }), { muted: false, volume: 0 });
});

test('clipIdentity keeps only the fields that have a value', async () => {
    const { clipIdentity } = await import('./clip-logic.ts');
    assert.deepEqual(clipIdentity({}), {});
    assert.deepEqual(
        clipIdentity({ disc: 0, position: 0, recording: '', release: '', rgid: '' }),
        {},
    );
    assert.deepEqual(
        clipIdentity({ disc: 2, position: 5, recording: 'r', release: 'e', rgid: 'g' }),
        {
            disc: 2,
            position: 5,
            recording: 'r',
            release: 'e',
            rgid: 'g',
        },
    );
    assert.deepEqual(clipIdentity({ disc: -1, position: 1.5, rgid: 'g' }), { rgid: 'g' });
    // The place is a tiebreak for an identity: with no id of any kind it is not sent.
    assert.deepEqual(clipIdentity({ disc: 1, position: 2 }), {});
    assert.deepEqual(clipIdentity({ disc: 1, position: 2, recording: 'r' }), {
        disc: 1,
        position: 2,
        recording: 'r',
    });
});
