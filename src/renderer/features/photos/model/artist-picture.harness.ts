import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { pictureFor, pictureHintOf } from './artist-picture.ts';

/**
 * Artist photos (Task D9): which picture an artist gets, from what Navidrome says it holds, what
 * lb-bot sent and what the Deezer lookup answered. The P2 fixture is Navidrome's own artist records
 * (two measured, one synthetic empty one).
 *
 *     node --test src/renderer/features/photos/model/artist-picture.harness.ts
 */

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const fixture: {
    expect: 'none' | 'real';
    id: string;
    largeImageUrl: string;
    mediumImageUrl: string;
    name: string;
    smallImageUrl: string;
}[] = JSON.parse(read('./fixtures/navidrome-artists.json'));
const byName = (name: string) => fixture.find((r) => r.name === name)!;

test('hintsFollowTheFixture', () => {
    for (const record of fixture) {
        assert.equal(pictureHintOf(record), record.expect, record.name);
    }
});

test('anUploadedImageIsReal', () => {
    assert.equal(pictureHintOf({ uploadedImage: 'x.jpg' }), 'real');
    assert.equal(
        pictureHintOf({ largeImageUrl: '', mediumImageUrl: '', smallImageUrl: '' }),
        'none',
    );
});

test('realPictureWins', () => {
    for (const name of ['Tyler, The Creator', 'The Weeknd']) {
        const record = byName(name);
        const picked = pictureFor({
            deezer: 'https://deezer/x.jpg',
            imageId: record.id,
            owned: true,
            pictureHint: pictureHintOf(record),
        });
        assert.deepEqual(picked, { imageId: record.id, imageUrl: null });
    }
});

test('noPictureUsesDeezer', () => {
    const record = byName('Tyler, The Creator & Bootsy Collins');
    const hint = pictureHintOf(record);
    assert.deepEqual(
        pictureFor({
            deezer: 'https://deezer/x.jpg',
            imageId: record.id,
            owned: true,
            pictureHint: hint,
        }),
        { imageId: null, imageUrl: 'https://deezer/x.jpg' },
    );
    // Else lb-bot's own picture, else Navidrome's placeholder beats an empty circle.
    assert.deepEqual(
        pictureFor({
            imageId: record.id,
            lbImageUrl: 'https://lb/x.jpg',
            owned: true,
            pictureHint: hint,
        }),
        { imageId: null, imageUrl: 'https://lb/x.jpg' },
    );
    assert.deepEqual(pictureFor({ imageId: record.id, owned: true, pictureHint: hint }), {
        imageId: record.id,
        imageUrl: null,
    });
});

test('unownedUsesLbImage', () => {
    assert.deepEqual(
        pictureFor({
            deezer: 'https://deezer/x.jpg',
            imageId: null,
            lbImageUrl: 'https://lb/x.jpg',
            owned: false,
        }),
        { imageId: null, imageUrl: 'https://lb/x.jpg' },
    );
    assert.deepEqual(pictureFor({ deezer: 'https://deezer/x.jpg', imageId: null, owned: false }), {
        imageId: null,
        imageUrl: 'https://deezer/x.jpg',
    });
    assert.deepEqual(pictureFor({ imageId: null, owned: false }), {
        imageId: null,
        imageUrl: null,
    });
});

test('oldServerNoPhotos', () => {
    // An old lb-bot or hub: no lb image, no Deezer answer. Same as before this task.
    assert.deepEqual(pictureFor({ imageId: 'ar-1', owned: true, pictureHint: 'none' }), {
        imageId: 'ar-1',
        imageUrl: null,
    });
    assert.deepEqual(pictureFor({ imageId: null, owned: false }), {
        imageId: null,
        imageUrl: null,
    });
});

test('noHintTrustsServer', () => {
    // Jellyfin, plain Subsonic, an older cache: never a Deezer replacement.
    assert.deepEqual(pictureFor({ deezer: 'https://deezer/x.jpg', imageId: 'ar-1', owned: true }), {
        imageId: 'ar-1',
        imageUrl: null,
    });
});

// The touched surfaces, relative to this file. Each draws an artist through the photo hook.
const SURFACES = [
    '../../discover/components/similar-artists-row.tsx',
    '../../discover/components/browse-row.tsx',
    '../../discover/components/stack-cards.tsx',
    '../../discover/components/discover-tile.tsx',
    '../../lbbot/routes/lbbot-follows-route.tsx',
    '../../discography/components/similar-artist-list.tsx',
    '../../artists/components/album-artist-detail-header.tsx',
    '../../library/components/artist-row.tsx',
    '../../search/components/row-image.tsx',
    '../../../components/item-card/item-card.tsx',
    '../../../components/item-list/item-table-list/columns/image-column.tsx',
];

test('everyTouchedSurfaceUsesThePhotoHook', () => {
    for (const file of SURFACES) {
        const src = read(file);
        assert.match(src, /<ArtistPhoto|<ArtistAwareImage|useArtistPicture\(|photo=\{\{/, file);
    }
});

test('photoArrivalKeepsBox', () => {
    // The photo component adds no element and sets no size of its own: what changes when a photo
    // lands is the pixels inside the box the surface sized.
    const photo = read('../components/artist-photo.tsx');
    assert.doesNotMatch(photo, /<div|<span|style=|width=|height=/);
    // Every `<ArtistPhoto` is given a box by the surface (a container class, or a width and height).
    for (const file of SURFACES) {
        const src = read(file);
        for (const m of src.matchAll(/<ArtistPhoto([\s\S]*?)\/>/g)) {
            assert.match(m[1], /containerClassName=|className=|width=\{/, `${file}: a box`);
        }
    }
    // The tile and the similar-artist cover keep the box they had (a cover container class).
    assert.match(read('../../discover/components/discover-tile.tsx'), /styles\.cover/);
    assert.match(
        read('../../discography/components/similar-artist-list.tsx'),
        /styles\.artistCover/,
    );
});

test('navidromeRecordsCarryTheHint', () => {
    // The normaliser sets it, and the controller no longer blanks the large URL it reads.
    assert.match(
        read('../../../../shared/api/navidrome/navidrome-normalize.ts'),
        /pictureHint: pictureHintOf\(item\)/,
    );
    assert.doesNotMatch(
        read('../../../api/navidrome/navidrome-controller.ts'),
        /largeImageUrl: undefined/,
    );
});
