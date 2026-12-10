import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { DISCOVER_ROWS } from './discover-rows.ts';
import {
    chartTileTarget,
    LB_CHARTS_BECAUSE,
    lbChartAlbums,
    weeklyMissingAlbums,
    weeklyMissingBecause,
    weeklyMissingPreScan,
    weeklyRowItems,
} from './listenbrainz-rows.ts';

/**
 * Discovery stage 2, Task D3: the helpers behind the ListenBrainz chart and the weekly
 * playlists (the rows are gone: the chart is on Charts, the weekly albums feed the Discover stack) (ids are the contract with Android, navi-connect/CLAUDE.md §6).
 *
 *     node --test src/renderer/features/discover/listenbrainz-rows.harness.ts
 */

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('every_catalogue_row_has_a_screen', () => {
    // The page is the stack now; the catalogue serves Home (a `case` per row) and the Browse hub's
    // previews (`BrowseRow feed=` / `FreshRow`). Both end in `default: null`, so a row neither
    // draws is silently absent. `weekly-playlists` is the Discover page's own first row.
    const discover = read('./routes/discover-route.tsx');
    const home = read('../home/routes/home-route.tsx');
    const hub = read('../browse/routes/browse-route.tsx');
    for (const row of DISCOVER_ROWS) {
        const onHome = home.includes(`case '${row.id}':`);
        const onHub =
            (row.id === 'charts' && hub.includes('feed="chart"')) ||
            (row.id === 'editorial' && hub.includes('feed="editorial"')) ||
            (row.id === 'fresh' && hub.includes('<FreshRow')) ||
            (row.id === 'weekly-playlists' && discover.includes('<WeeklyPlaylistsRow'));
        assert.ok(onHome || onHub, `no screen for ${row.id}`);
    }
});

test('the_page_is_the_stack_and_the_gone_rows_are_gone', () => {
    const route = read('./routes/discover-route.tsx');
    assert.ok(route.includes('useDiscoverStack'));
    for (const gone of ['mood-row.tsx', 'listenbrainz-reads-rows.tsx']) {
        assert.throws(() => read(`./components/${gone}`), gone);
    }
    assert.throws(() => read('../sonic/components/clap-search-modal.tsx'));
});

test('the_render_order_and_the_two_rows', () => {
    assert.deepEqual(
        DISCOVER_ROWS.map((row) => row.id),
        [
            'mixes',
            'fresh',
            'similar-artists',
            'charts',
            'editorial',
            'weekly-playlists',
            'rediscovery',
        ],
    );
    // The ListenBrainz chart is a source switch on the Charts page, the playlists and the albums
    // from them are the one `weekly-playlists` row, and Search by sound moved to search.
    const ids = DISCOVER_ROWS.map((row) => row.id as string);
    for (const gone of ['lb-charts', 'weekly-missing', 'listenbrainz', 'mood']) {
        assert.ok(!ids.includes(gone), gone);
    }
});

test('the_reason_lines', () => {
    assert.equal(
        LB_CHARTS_BECAUSE,
        "Popularity among ListenBrainz's listeners, not a recommendation",
    );
    assert.equal(
        weeklyMissingBecause(0),
        'Albums your ListenBrainz weekly playlists name that your library lacks',
    );
    assert.equal(
        weeklyMissingBecause(3),
        'Albums your ListenBrainz weekly playlists name that your library lacks, and 3 loose tracks',
    );
    assert.equal(
        weeklyMissingBecause(1),
        'Albums your ListenBrainz weekly playlists name that your library lacks, and 1 loose track',
    );
});

const chartAlbum = (over: Record<string, unknown> = {}) => ({
    artist: 'Kiosk',
    artistMbids: [],
    coverUrl: '',
    plays: 10,
    releaseAlbumId: '',
    releaseOwned: false,
    rgid: 'rg-1',
    title: 'Low Country',
    ...over,
});

test('the_chart_renders_nothing_until_ready', () => {
    assert.deepEqual(lbChartAlbums(null), []);
    assert.deepEqual(lbChartAlbums(undefined), []);
    assert.deepEqual(
        lbChartAlbums({ albums: [], artists: [], fetchedAt: 0, range: 'week', ready: false }),
        [],
    );
    const ready = { albums: [chartAlbum()], artists: [], fetchedAt: 0, range: 'week', ready: true };
    assert.equal(lbChartAlbums(ready).length, 1);
});

test('a_chart_tile_opens_by_id', () => {
    // Owned with the library's album id: the library album.
    assert.deepEqual(chartTileTarget(chartAlbum({ releaseAlbumId: 'al-1', releaseOwned: true })), {
        albumId: 'al-1',
        kind: 'library',
    });
    // Owned without one (the contract allows it), or not owned: the album page by release group,
    // which redirects to the library's album when it has one.
    for (const album of [chartAlbum({ releaseOwned: true }), chartAlbum()]) {
        assert.deepEqual(chartTileTarget(album), {
            artist: 'Kiosk',
            kind: 'external',
            rgid: 'rg-1',
            title: 'Low Country',
        });
    }
});

const missing = (over: Record<string, unknown> = {}) => ({
    albums: [
        {
            album: 'Low Country',
            artist: 'Kiosk',
            coverUrl: '',
            groupId: 'g-1',
            missingCount: 9,
            playlists: ['Weekly Exploration'],
            rgid: 'rg-1',
            total: 11,
        },
    ],
    looseTracks: 0,
    pendingRescan: 0,
    scannedAt: 1763240000,
    ...over,
});

test('the_weekly_row_renders_nothing_without_albums', () => {
    assert.deepEqual(weeklyMissingAlbums(null), []);
    assert.deepEqual(weeklyMissingAlbums(undefined), []);
    // Before any scan.
    assert.deepEqual(weeklyMissingAlbums(missing({ scannedAt: null })), []);
    // A scan that found nothing, or every group hidden: no rows.
    assert.deepEqual(weeklyMissingAlbums(missing({ albums: [], looseTracks: 4 })), []);
    assert.equal(weeklyMissingAlbums(missing()).length, 1);
});

// B-503 (walk, 2026-11-16): an answer from before any scan is not kept fresh for an hour, so the
// next mount or event after the Monday scan reads the row again.

test('a_pre_scan_answer_is_stale', () => {
    assert.equal(weeklyMissingPreScan(missing({ albums: [], scannedAt: null })), true);
    assert.equal(weeklyMissingPreScan(missing({ scannedAt: null })), true);
    assert.equal(weeklyMissingPreScan(missing()), false);
    assert.equal(weeklyMissingPreScan(missing({ albums: [] })), false);
    // No answer is `staleUnlessAnswered`'s case, not this one.
    assert.equal(weeklyMissingPreScan(null), false);
    assert.equal(weeklyMissingPreScan(undefined), false);
});

test('playlistsAlwaysFirst', () => {
    const playlists = [{ id: 'p1' }, { id: 'p2' }];
    const albums = missing().albums;
    const items = weeklyRowItems(playlists, albums);
    assert.deepEqual(
        items.map((i) => i.key),
        ['playlist:p1', 'playlist:p2', 'album:rg-1'],
    );
    // Playlists stay first however the albums arrive, and a repeated playlist or album shows once.
    const twice = weeklyRowItems([...playlists, { id: 'p1' }], [...albums, ...albums]);
    assert.deepEqual(
        twice.map((i) => i.kind),
        ['playlist', 'playlist', 'album'],
    );
});

test('emptyRendersNothing', () => {
    assert.deepEqual(weeklyRowItems([], []), []);
    // An album with nothing missing is not shown; playlists alone still make a row.
    assert.deepEqual(weeklyRowItems([], [{ ...missing().albums[0], missingCount: 0 }]), []);
    assert.equal(weeklyRowItems([{ id: 'p' }], []).length, 1);
});

test('albumsCarryGet', () => {
    const [album] = weeklyRowItems([], missing().albums);
    assert.equal(album.kind, 'album');
    assert.equal(album.action, 'get');
    assert.equal(album.badge, 'notInLibrary');
    const [playlist] = weeklyRowItems([{ id: 'p' }], []);
    assert.equal(playlist.action, 'open');
    assert.equal(playlist.badge, null);
    // No release group: keyed by the group, still listed.
    const loose = weeklyRowItems([], [{ ...missing().albums[0], rgid: '' }]);
    assert.equal(loose[0].key, 'album:g-1');
});
