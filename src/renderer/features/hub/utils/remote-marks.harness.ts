import assert from 'node:assert/strict';
import test from 'node:test';

import { patchMarks, remoteMarks } from './remote-marks.ts';

/**
 * B-668:  node --test src/renderer/features/hub/utils/remote-marks.harness.ts
 *
 * The stars and the heart a controller draws for a remote track. Worbus for Android publishes
 * tracks without `rating` or `favorite`, and a desktop that takes a session over by transfer keeps
 * the hub's copy, so on a controller a rated song read as unrated.
 */

const rated = { userFavorite: true, userRating: 5 };

test("a track without a rating or a favourite takes the fetched song's", () => {
    assert.deepEqual(remoteMarks({}, rated), { userFavorite: true, userRating: 5 });
});

test('a track that carries them wins over the fetched song (the publisher knows the latest)', () => {
    assert.deepEqual(remoteMarks({ favorite: false, rating: 2 }, rated), {
        userFavorite: false,
        userRating: 2,
    });
});

test('a null rating on the wire is "unrated", not "unknown"', () => {
    assert.deepEqual(remoteMarks({ favorite: true, rating: null }, rated), {
        userFavorite: true,
        userRating: null,
    });
});

test('nothing on the wire and nothing fetched yet reads as unrated, not favourite', () => {
    assert.deepEqual(remoteMarks({}, null), { userFavorite: false, userRating: null });
    assert.deepEqual(remoteMarks({}, undefined), { userFavorite: false, userRating: null });
});

test('a local rating patches the fetched song, so the next session frame does not put the old one back', () => {
    const cache = new Map([
        ['a', { id: 'a', userFavorite: false, userRating: 1 }],
        ['b', { id: 'b', userFavorite: false, userRating: 3 }],
    ]);
    const before = cache.get('a');
    patchMarks(cache, ['a', 'missing'], { userRating: 4 });
    assert.deepEqual(cache.get('a'), { id: 'a', userFavorite: false, userRating: 4 });
    assert.notEqual(cache.get('a'), before, 'a new object, so a memo over it moves');
    assert.deepEqual(cache.get('b'), { id: 'b', userFavorite: false, userRating: 3 });
    assert.equal(cache.has('missing'), false, 'an id never fetched is not invented');
    assert.deepEqual(remoteMarks({}, cache.get('a')), { userFavorite: false, userRating: 4 });
});

test('a favourite patch leaves the rating alone', () => {
    const cache = new Map([['a', { id: 'a', userFavorite: false, userRating: 3 }]]);
    patchMarks(cache, ['a'], { userFavorite: true });
    assert.deepEqual(cache.get('a'), { id: 'a', userFavorite: true, userRating: 3 });
});
