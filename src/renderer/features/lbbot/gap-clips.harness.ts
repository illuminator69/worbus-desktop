import type { LbBotGapTrackState, LbBotTrack } from '/@/shared/types/lbbot-types';

import assert from 'node:assert/strict';
import test from 'node:test';

import { CLIP_IDLE, type ClipState } from '../preview/clip-logic.ts';
import {
    GAP_CLIPS_EMPTY,
    gapClipKey,
    gapClipList,
    gapClipStops,
    gapClipTracks,
} from './gap-clips.ts';

/**
 * Gaps and clips (Task D1): the owned album page's gaps box plays a clip of each missing track. The
 * box's missing rows become the clip player's track list (`gapClipTracks`): album and artist from the
 * gap record, the length from the release's tracklist by disc and position, else by title, else 0.
 * The list the player holds (`gapClipList`) keeps its rows' meaning for the box's life: the same
 * object across polls that change nothing, a landed track's row emptied in place (no row moves under
 * a playing clip), a new missing track appended. `gapClipStops` says when a playing clip's row has
 * left.
 *
 *     node --test src/renderer/features/lbbot/gap-clips.harness.ts
 */

const slot = (
    position: number,
    state: LbBotGapTrackState,
    disc = 1,
    title = `T${disc}-${position}`,
) => ({
    disc,
    downloadError: '',
    position,
    state,
    title,
});

const gapOf = (tracks: ReturnType<typeof slot>[]) => ({
    album: 'Drukqs',
    artist: 'Aphex Twin',
    stalledPlacement: false,
    status: 'ready' as const,
    tracks,
});

const row = (
    disc: number,
    position: number,
    title: string,
    durationSeconds?: number,
): LbBotTrack => ({
    disc,
    position,
    title,
    ...(durationSeconds ? { durationSeconds } : {}),
});

test('the missing rows in the missing list order, with the gap album and artist', () => {
    const gap = gapOf([
        slot(1, 'present'),
        slot(2, 'missing'),
        slot(3, 'done'),
        slot(4, 'failed'),
        slot(1, 'missing', 2),
    ]);
    const tracks = gapClipTracks(gap, []);
    assert.deepEqual(
        tracks.map((t) => t.title),
        ['T1-2', 'T1-4', 'T2-1'],
    );
    for (const t of tracks) {
        assert.equal(t.album, 'Drukqs');
        assert.equal(t.artist, 'Aphex Twin');
    }
});

test('durations by disc and position, else by title, else 0', () => {
    const gap = gapOf([
        slot(2, 'missing', 1, 'Vordhosbn'),
        // Disc 2 position 2: the tracklist has the same position on disc 1, a different track.
        slot(2, 'missing', 2, 'Avril 14th'),
        // Disc 0 (an older row): no slot to match by place, so by its title.
        slot(5, 'missing', 0, 'Mt Saint Michel'),
        slot(9, 'missing', 1, 'Nobody Has This'),
    ]);
    const tracklist = [
        row(1, 2, 'Vordhosbn', 287),
        row(2, 2, 'Avril 14th', 125.4),
        row(2, 7, 'mt saint michel', 445),
    ];
    assert.deepEqual(
        gapClipTracks(gap, tracklist).map((t) => t.durationMs),
        [287_000, 125_400, 445_000, 0],
    );
});

test('no tracklist yet: every length 0, nothing else held back', () => {
    const gap = gapOf([slot(1, 'missing'), slot(2, 'missing')]);
    assert.deepEqual(
        gapClipTracks(gap, undefined).map((t) => [t.title, t.durationMs]),
        [
            ['T1-1', 0],
            ['T1-2', 0],
        ],
    );
});

test('a row whose disc is unknown on the tracklist side matches by title, never by position alone', () => {
    const gap = gapOf([slot(3, 'missing', 1, 'Real Title')]);
    const tracklist: LbBotTrack[] = [{ durationSeconds: 100, position: 3, title: 'Another' }];
    assert.deepEqual(
        gapClipTracks(gap, tracklist).map((t) => t.durationMs),
        [0],
    );
});

test('the list is the same object across polls with the same missing tracks', () => {
    const gap = gapOf([slot(1, 'present'), slot(2, 'missing'), slot(3, 'missing')]);
    const first = gapClipList(GAP_CLIPS_EMPTY, gap, []);
    assert.equal(first.tracks.length, 2);
    // A poll: a new record object, the same tracks (a state the box does not count changes too).
    const again = gapOf([slot(1, 'present'), slot(2, 'missing'), slot(3, 'failed')]);
    assert.equal(gapClipList(first, again, []), first);
    // No record (a read failed): the list is kept.
    assert.equal(gapClipList(first, null, []), first);
});

test('the lengths arriving change the tracks in place, not the rows', () => {
    const gap = gapOf([slot(2, 'missing'), slot(3, 'missing')]);
    const first = gapClipList(GAP_CLIPS_EMPTY, gap, undefined);
    const next = gapClipList(first, gap, [row(1, 2, 'T1-2', 200), row(1, 3, 'T1-3', 300)]);
    assert.notEqual(next, first);
    assert.deepEqual(next.keys, first.keys);
    assert.deepEqual(
        next.tracks.map((t) => t?.durationMs),
        [200_000, 300_000],
    );
});

test('a track leaving the missing list empties only its row; a new missing track is appended', () => {
    const gap = gapOf([slot(1, 'missing'), slot(2, 'missing'), slot(3, 'missing')]);
    const first = gapClipList(GAP_CLIPS_EMPTY, gap, []);
    // Track 2 lands mid-clip.
    const landed = gapClipList(
        first,
        gapOf([slot(1, 'missing'), slot(2, 'done'), slot(3, 'missing')]),
        [],
    );
    assert.deepEqual(landed.keys, first.keys);
    assert.deepEqual(
        landed.tracks.map((t) => t?.title ?? null),
        ['T1-1', null, 'T1-3'],
    );
    // A re-check finds track 4 missing as well: it is row 3, and rows 0 to 2 keep their meaning.
    const more = gapClipList(
        landed,
        gapOf([slot(1, 'missing'), slot(2, 'done'), slot(3, 'missing'), slot(4, 'missing')]),
        [],
    );
    assert.deepEqual(
        more.tracks.map((t) => t?.title ?? null),
        ['T1-1', null, 'T1-3', 'T1-4'],
    );
    assert.deepEqual(more.keys.slice(0, 3), first.keys);
});

test('a row is its disc, its position and its title: another edition is another row', () => {
    assert.notEqual(gapClipKey(slot(1, 'missing', 1, 'A')), gapClipKey(slot(1, 'missing', 1, 'B')));
    assert.notEqual(gapClipKey(slot(1, 'missing', 1, 'A')), gapClipKey(slot(1, 'missing', 2, 'A')));
    assert.equal(gapClipKey(slot(1, 'missing', 1, 'A')), gapClipKey(slot(1, 'failed', 1, 'A')));
});

test('the clip stops when its own row has left, and only then', () => {
    const tracks = [{ album: 'a', artist: 'b', durationMs: 0, title: 'x' }, null];
    const at = (phase: ClipState['phase'], r: null | number) => ({ ...CLIP_IDLE, phase, row: r });
    assert.equal(gapClipStops(at('playing', 1), tracks), true);
    assert.equal(gapClipStops(at('loading', 1), tracks), true);
    assert.equal(gapClipStops(at('playing', 0), tracks), false);
    // Idle or an outcome line: nothing plays, nothing to stop.
    assert.equal(gapClipStops(at('none', 1), tracks), false);
    assert.equal(gapClipStops(at('idle', null), tracks), false);
});
