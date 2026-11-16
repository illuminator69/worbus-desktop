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
} from './listenbrainz-rows.ts';

/**
 * Discovery stage 2, Task D3: the two ListenBrainz Discover rows, `lb-charts` and
 * `weekly-missing` (ids are the contract with Android, navi-connect/CLAUDE.md §6).
 *
 *     node --test src/renderer/features/discover/listenbrainz-rows.harness.ts
 */

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('every_catalogue_row_has_a_case_in_the_screen', () => {
    // `renderRow` ends in `default: null`, so a row the switch forgets is silently absent.
    const route = read('./routes/discover-route.tsx');
    for (const row of DISCOVER_ROWS) {
        assert.ok(route.includes(`case '${row.id}':`), `no case for ${row.id}`);
    }
});

test('the_render_order_and_the_two_rows', () => {
    assert.deepEqual(
        DISCOVER_ROWS.map((row) => row.id),
        [
            'mixes',
            'fresh',
            'similar-artists',
            'charts',
            'lb-charts',
            'editorial',
            'listenbrainz',
            'weekly-missing',
            'rediscovery',
            'mood',
        ],
    );
    const by = new Map(DISCOVER_ROWS.map((row) => [row.id, row]));
    assert.deepEqual(by.get('lb-charts'), {
        capability: { kind: 'lbbot', route: 'GET /lb/charts/listenbrainz' },
        id: 'lb-charts',
        title: 'Most played on ListenBrainz this week',
    });
    assert.deepEqual(by.get('weekly-missing'), {
        capability: { kind: 'lbbot', route: 'GET /lb/playlists/missing' },
        id: 'weekly-missing',
        title: 'From your weekly playlists, not in your library',
    });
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
