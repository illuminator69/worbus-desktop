import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { clipFindParams } from './clip-find-params.ts';

/**
 * Clips by identity (Task D1): the query `GET /lb/clip` is asked with. The album's and the track's
 * MusicBrainz identity (`rgid`, `release`, `recording`, `disc`, `position`) ride along only when they
 * have a value: an older app, or a row without ids, asks exactly what it always asked. lb-bot ignores
 * a malformed one (Ruling 2), so nothing is validated here beyond "has a value".
 *
 *     node --test src/main/features/core/lbbot/clip-find-params.harness.ts
 */

test('with no identity the query is exactly the one before this round', () => {
    assert.deepEqual(
        clipFindParams({
            album: 'Venus and Mars',
            artist: 'Wings',
            durationMs: 231000,
            title: 'Rock Show',
        }),
        { album: 'Venus and Mars', artist: 'Wings', durationMs: '231000', title: 'Rock Show' },
    );
    // Byte for byte: the same keys in the same order (the order is the query string's).
    assert.deepEqual(
        Object.keys(clipFindParams({ album: 'A', artist: 'B', durationMs: 1, title: 'T' })),
        ['album', 'artist', 'durationMs', 'title'],
    );
    assert.equal(
        new URLSearchParams(
            clipFindParams({ album: 'A', artist: 'B', durationMs: 1000, title: 'T' }),
        ).toString(),
        'album=A&artist=B&durationMs=1000&title=T',
    );
    // Missing fields stay the empty strings they were.
    assert.deepEqual(clipFindParams({ artist: '', title: '' } as never), {
        album: '',
        artist: '',
        durationMs: '',
        title: '',
    });
});

test('empty and zero identity is left out: no empty rgid=, no disc=0', () => {
    const params = clipFindParams({
        album: 'A',
        artist: 'B',
        disc: 0,
        position: 0,
        recording: '',
        release: '',
        rgid: '',
        title: 'T',
    });
    assert.deepEqual(Object.keys(params).sort(), ['album', 'artist', 'durationMs', 'title']);
});

test('every identity field with a value is sent, under the contract names', () => {
    const params = clipFindParams({
        album: 'A',
        artist: 'B',
        disc: 2,
        durationMs: 1000,
        position: 5,
        recording: 'rec-1',
        release: 'rel-1',
        rgid: 'rg-1',
        title: 'T',
    });
    assert.deepEqual(params, {
        album: 'A',
        artist: 'B',
        disc: '2',
        durationMs: '1000',
        position: '5',
        recording: 'rec-1',
        release: 'rel-1',
        rgid: 'rg-1',
        title: 'T',
    });
});

test('only the fields that have values are sent', () => {
    const params = clipFindParams({ artist: 'B', position: 3, rgid: 'rg-1', title: 'T' });
    assert.deepEqual(Object.keys(params).sort(), [
        'album',
        'artist',
        'durationMs',
        'position',
        'rgid',
        'title',
    ]);
    assert.equal(params.rgid, 'rg-1');
    assert.equal(params.position, '3');
});

test('a disc or position that is not a positive whole number is left out', () => {
    for (const bad of [-1, 0, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
        const params = clipFindParams({ artist: 'B', disc: bad, position: bad, title: 'T' });
        assert.equal('disc' in params, false, `disc ${bad}`);
        assert.equal('position' in params, false, `position ${bad}`);
    }
});

test('the handler, the preload and the clip player use the one builder and pass the identity on', () => {
    const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
    assert.match(read('./index.ts'), /params: clipFindParams\(args\)/);
    assert.match(read('../../../../preload/lbbot.ts'), /clipFind = \(args: ClipFindArgs\)/);
    assert.match(
        read('../../../../renderer/features/preview/use-clip-player.ts'),
        /\.\.\.clipIdentity\(track\)/,
    );
});
