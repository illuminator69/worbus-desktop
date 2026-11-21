import assert from 'node:assert/strict';
import test from 'node:test';

import {
    toArtistPopularity,
    toListenBrainzChart,
    toPlaylistsMissing,
} from './listenbrainz-reads-body.ts';

/**
 * Discovery stage 2, Task D1: the three ListenBrainz reads as the renderer gets them. Each is an
 * allow-list of the contract's keys (PROTOCOL §15); a row without a release-group id is dropped,
 * because every one of them is joined and opened by that id and nothing else.
 *
 *     node --test src/main/features/core/lbbot/listenbrainz-reads-body.harness.ts
 */

const RG = (n: number) => `00000000-0000-0000-0000-00000000000${n}`;

test('popularity_rows_in_listenbrainz_order', () => {
    const body = toArtistPopularity({
        albums: [
            {
                listeners: 9,
                plays: 90,
                popular: true,
                rgid: RG(1),
                secondaryTypes: [],
                type: 'Album',
            },
            {
                listeners: 8,
                plays: 80,
                popular: false,
                rgid: RG(2),
                secondaryTypes: ['Live'],
                type: 'Album',
            },
            { listeners: 1, plays: 70, rgid: '', type: 'Single' },
            { listeners: 1, plays: '60', rgid: RG(3), type: 'Single' },
            // A plain Album lb-bot did not mark (fourth by plays): never labelled here.
            {
                listeners: 1,
                plays: 50,
                popular: false,
                rgid: RG(4),
                secondaryTypes: [],
                type: 'Album',
            },
        ],
        fetchedAt: 1763240000.5,
        known: true,
        mbid: 'a-1',
        source: 'ListenBrainz',
    });
    assert.ok(body);
    assert.equal(body.known, true);
    assert.equal(body.mbid, 'a-1');
    assert.equal(body.fetchedAt, 1763240000.5);
    assert.deepEqual(
        body.albums.map((row) => row.rgid),
        [RG(1), RG(2), RG(3), RG(4)],
    );
    assert.equal(body.albums[3].popular, false);
    assert.deepEqual(body.albums[1], {
        listeners: 8,
        plays: 80,
        popular: false,
        rgid: RG(2),
        secondaryTypes: ['Live'],
        type: 'Album',
    });
    // `popular` is lb-bot's mark; a row without it is not popular, and nothing is recomputed.
    assert.equal(body.albums[2].popular, false);
    assert.equal(body.albums[2].plays, 60);
    assert.deepEqual(body.albums[2].secondaryTypes, []);
});

test('popularity_known_reads_the_answer', () => {
    // ListenBrainz's 401: an answer, not a failure.
    const unknown = toArtistPopularity({
        // Rows with `known: false` (lb-bot sends none): still no rows.
        albums: [{ plays: 9, popular: true, rgid: RG(1), type: 'Album' }],
        known: false,
        mbid: 'a-1',
    });
    assert.ok(unknown);
    assert.equal(unknown.known, false);
    assert.deepEqual(unknown.albums, []);
    // A missing `known` reads true only when there are rows.
    assert.equal(toArtistPopularity({ albums: [], mbid: 'a-1' })?.known, false);
    assert.equal(
        toArtistPopularity({ albums: [{ plays: 1, rgid: RG(1), type: 'Album' }], mbid: 'a-1' })
            ?.known,
        true,
    );
    // No answer (an unreachable hub, a 502): null, and the page hides the sort.
    assert.equal(toArtistPopularity(null), null);
});

test('chart_rows_and_ready', () => {
    const body = toListenBrainzChart({
        albums: [
            {
                artist: 'Kiosk',
                artistMbids: ['m-1', 7],
                coverUrl: 'https://coverartarchive.org/release/r-1/front-250',
                plays: 1200,
                releaseAlbumId: 'al-1',
                releaseOwned: true,
                rgid: RG(1),
                title: 'Low Country',
            },
            { artist: 'Nobody', plays: 3, rgid: '', title: 'No id' },
        ],
        artists: [
            { artistId: 'ar-1', mbid: 'm-1', name: 'Kiosk', owned: true, plays: 5000 },
            { artistId: '', mbid: 'm-2', name: 'Other', owned: false, path: '/x', plays: 10 },
        ],
        fetchedAt: 10,
        range: 'week',
        ready: true,
        source: 'ListenBrainz',
    });
    assert.ok(body);
    assert.equal(body.ready, true);
    assert.equal(body.range, 'week');
    assert.deepEqual(body.albums, [
        {
            artist: 'Kiosk',
            artistMbids: ['m-1'],
            coverUrl: 'https://coverartarchive.org/release/r-1/front-250',
            plays: 1200,
            releaseAlbumId: 'al-1',
            releaseOwned: true,
            rgid: RG(1),
            title: 'Low Country',
        },
    ]);
    assert.deepEqual(body.artists[1], {
        artistId: '',
        mbid: 'm-2',
        name: 'Other',
        owned: false,
        plays: 10,
    });
});

test('chart_not_ready_and_range_echoed', () => {
    const body = toListenBrainzChart({ albums: [], artists: [], range: 'decade', ready: false });
    assert.ok(body);
    assert.equal(body.ready, false);
    assert.equal(body.range, 'decade');
    assert.deepEqual(body.albums, []);
    assert.deepEqual(body.artists, []);
    assert.equal(toListenBrainzChart(null), null);
});

test('playlists_missing_rows', () => {
    const body = toPlaylistsMissing({
        albums: [
            {
                album: 'Low Country',
                artist: 'Kiosk',
                coverUrl: 'https://coverartarchive.org/release-group/x/front-250',
                groupId: 'g-1',
                missingCount: 9,
                path: '/music/Kiosk',
                playlists: ['Weekly Exploration', 3],
                rgid: RG(1),
                source: 'peer',
                total: 11,
            },
            { album: 'Old scan', artist: 'Kiosk', groupId: 'g-2', rgid: '' },
        ],
        looseTracks: 4,
        pendingRescan: 1,
        scannedAt: 1763240000,
    });
    assert.ok(body);
    assert.deepEqual(body, {
        albums: [
            {
                album: 'Low Country',
                artist: 'Kiosk',
                coverUrl: 'https://coverartarchive.org/release-group/x/front-250',
                groupId: 'g-1',
                missingCount: 9,
                playlists: ['Weekly Exploration'],
                rgid: RG(1),
                total: 11,
            },
        ],
        looseTracks: 4,
        pendingRescan: 1,
        scannedAt: 1763240000,
    });
});

test('playlists_missing_before_any_scan', () => {
    const body = toPlaylistsMissing({ albums: [], looseTracks: 0, scannedAt: null });
    assert.ok(body);
    assert.equal(body.scannedAt, null);
    assert.equal(body.pendingRescan, 0);
    assert.deepEqual(body.albums, []);
    assert.equal(toPlaylistsMissing(null), null);
});

// Cover fix (2026-11-21): `hasCover` survives the allow-list; absent stays absent (unknown), and a
// non-boolean is dropped.
test('chart_rows_carry_hasCover_only_when_lb_bot_sends_a_boolean', () => {
    const album = (patch: Record<string, unknown>) =>
        toListenBrainzChart({
            albums: [{ coverUrl: '', rgid: RG(1), title: 'T', ...patch }],
            ready: true,
        })!.albums[0];
    assert.equal(album({ hasCover: false }).hasCover, false);
    assert.equal(album({ hasCover: true }).hasCover, true);
    for (const patch of [{}, { hasCover: 'no' }, { hasCover: 0 }, { hasCover: null }]) {
        assert.equal('hasCover' in album(patch), false, JSON.stringify(patch));
    }
});
