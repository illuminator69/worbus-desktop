import type { LbBotTrack } from '/@/shared/types/lbbot-types';

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { albumClipListKey, albumClipTracks } from './album-clips.ts';

/**
 * Clips by identity (Task D1): the not-owned album page's clip tracks carry the album's and the
 * track's identity. `rgid` is the page's release group; `release` is the release whose tracklist the
 * page shows (the picked edition's, not the first variant's); `recording`, `disc` and `position` are
 * the tracklist row's. The page names the list by `albumClipListKey`, so the same rows arriving again
 * with their ids filled in a moment later do not reset a playing clip.
 *
 *     node --test src/renderer/features/lbbot/album-clips.harness.ts
 */

const tl = (position: number, title: string, extra: Partial<LbBotTrack> = {}): LbBotTrack => ({
    disc: 1,
    durationSeconds: 200,
    position,
    title,
    ...extra,
});

const ctx = (release: string) => ({
    album: 'Venus and Mars',
    artist: 'Wings',
    release,
    rgid: 'rg-1',
});

test('each row carries rgid, release, recording, disc and position', () => {
    const tracks = albumClipTracks(ctx('rel-A'), [
        tl(1, 'Venus and Mars', { recordingMbid: 'rec-1' }),
        tl(2, 'Rock Show', { disc: 2, recordingMbid: 'rec-2' }),
    ]);
    assert.deepEqual(tracks, [
        {
            album: 'Venus and Mars',
            artist: 'Wings',
            disc: 1,
            durationMs: 200000,
            position: 1,
            recording: 'rec-1',
            release: 'rel-A',
            rgid: 'rg-1',
            title: 'Venus and Mars',
        },
        {
            album: 'Venus and Mars',
            artist: 'Wings',
            disc: 2,
            durationMs: 200000,
            position: 2,
            recording: 'rec-2',
            release: 'rel-A',
            rgid: 'rg-1',
            title: 'Rock Show',
        },
    ]);
});

test("another edition picked: the release is that edition's, with its own rows", () => {
    const rows = [tl(1, 'Venus and Mars', { recordingMbid: 'rec-9' })];
    assert.equal(albumClipTracks(ctx('rel-A'), rows)[0].release, 'rel-A');
    assert.equal(albumClipTracks(ctx('rel-B'), rows)[0].release, 'rel-B');
    assert.notEqual(albumClipListKey('rg-1', 'rel-A'), albumClipListKey('rg-1', 'rel-B'));
});

test("a row without a recording id, a disc or a release still makes today's track", () => {
    const today = {
        album: 'Venus and Mars',
        artist: 'Wings',
        durationMs: 200000,
        title: 'Rock Show',
    };
    const [bare] = albumClipTracks(
        { album: 'Venus and Mars', artist: 'Wings', release: '', rgid: '' },
        [{ durationSeconds: 200, position: 0, title: 'Rock Show' }],
    );
    assert.deepEqual(bare, today);
    // The release group alone (the release not known yet) is sent on its own.
    const [group] = albumClipTracks({ ...ctx(''), release: '' }, [
        { durationSeconds: 200, position: 0, title: 'Rock Show' },
    ]);
    assert.deepEqual(group, { ...today, rgid: 'rg-1' });
});

test('no tracklist: no rows', () => {
    assert.deepEqual(albumClipTracks(ctx('rel-A'), undefined), []);
});

test('the list is named by album and release: another edition or album is another list', () => {
    assert.equal(albumClipListKey('rg-1', 'rel-A'), albumClipListKey('rg-1', 'rel-A'));
    assert.notEqual(albumClipListKey('rg-1', 'rel-A'), albumClipListKey('rg-2', 'rel-A'));
});

// Source pins: the page's two decisions and the main process's two mappings live in files a harness
// cannot load (React, electron), so the lines that carry them are read as text.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test("the route names its clip list and sends the tracklist's own release", () => {
    const route = read('./routes/lbbot-external-album-route.tsx');
    assert.match(route, /clipRelease = request\.tracklistRelease/);
    assert.match(route, /clipListKey = albumClipListKey\(rgid, clipRelease\)/);
    assert.match(route, /<ClipPlayerProvider listKey=\{clipListKey\} tracks=\{clipTracks\}>/);
});

test('the request hook returns the release the tracklist was read for', () => {
    const hook = read('./hooks/use-album-request.ts');
    assert.match(hook, /useLbBotTracklist\(releaseMbid\)/);
    assert.match(hook, /tracklistRelease: releaseMbid/);
});

test('the main process carries the recording ids', () => {
    const main = read('../../../main/features/core/lbbot/index.ts');
    // The tracklist route names the recording `mbid`; a gap row names it `recordingMbid`.
    assert.match(main, /const recordingMbid = str\(r\.mbid\);/);
    // ...and the id is what lands on the tracklist row (left off when lb-bot gives none).
    assert.match(main, /\.\.\.\(recordingMbid \? \{ recordingMbid \} : \{\}\),/);
    assert.match(main, /recordingMbid: str\(r\.recordingMbid\),\n\s+state:/);
});

test('the tracklist query is keyed with the shape segment, so pre-ids entries are not hydrated', () => {
    const hook = read('./hooks/use-lbbot.ts');
    assert.match(hook, /queryKey: \['lbbot', 'tracklist', releaseMbid, 'rec'\]/);
});
