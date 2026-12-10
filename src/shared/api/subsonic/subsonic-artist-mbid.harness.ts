import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * Found in the walk: `search3` answers each artist with its `musicBrainzId`, but the Subsonic
 * normaliser set `mbz: null`, so an owned artist never matched the same artist on MusicBrainz and
 * the search showed it twice (once in the library, once "Not in library"). The artist keeps the id.
 *
 *     node --test src/shared/api/subsonic/subsonic-artist-mbid.harness.ts
 */

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('theArtistSchemaAndNormaliserKeepTheMusicBrainzId', () => {
    const types = read('./subsonic-types.ts');
    const albumArtist = types.slice(
        types.indexOf('const albumArtist = z.object'),
        types.indexOf('const albumArtistList'),
    );
    assert.match(albumArtist, /musicBrainzId: z\.string\(\)\.optional\(\)/);
    const entry = types.slice(
        types.indexOf('const artistListEntry'),
        types.indexOf('const artistInfoParameters'),
    );
    assert.match(entry, /musicBrainzId: true/);
    const norm = read('./subsonic-normalize.ts');
    const fn = norm.slice(
        norm.indexOf('const normalizeAlbumArtist'),
        norm.indexOf('similarArtists:', norm.indexOf('const normalizeAlbumArtist')),
    );
    assert.match(fn, /mbz: item\.musicBrainzId \|\| null/);
});
