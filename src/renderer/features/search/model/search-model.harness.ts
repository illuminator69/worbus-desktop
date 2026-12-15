import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import type {
    Group,
    Half,
    LibraryHalf,
    LibraryHits,
    OutsideAlbum,
    OutsideArtist,
    Row,
} from './search-model.ts';

import {
    ALL_CAPS,
    allViewGroups,
    groupHidden,
    libraryPlaylistHits,
    outsideRows,
    PAGE_CAPS,
    pageHasNothingToDraw,
    PANEL_CAPS,
    rowActions,
    searchPhase,
    typeGroups,
} from './search-model.ts';

/**
 * The search model (Task D1): ownership badges, group order, reserved slots and the phase that says
 * "nothing found" only when every source answered empty.
 *
 *     node --test src/renderer/features/search/model/search-model.harness.ts
 */

const row = (kind: Row['kind'], n: number, extra: Partial<Row> = {}): Row => ({
    id: `${kind}${n}`,
    key: `${kind}:${n}`,
    kind,
    subtitle: '',
    title: `${kind} ${n}`,
    ...extra,
});

const rows = (kind: Row['kind'], count: number): Row[] =>
    Array.from({ length: count }, (_, i) => row(kind, i));

const hits = (over: Partial<LibraryHits> = {}): LibraryHits => ({
    albums: [],
    artists: [],
    playlists: [],
    songs: [],
    ...over,
});

const artist = (name: string, mbid: string): OutsideArtist => ({ mbid, name });

const album = (rgid: string, extra: Partial<OutsideAlbum> = {}): OutsideAlbum => ({
    artist: 'Moth Season',
    coverUrl: '',
    releaseAlbumId: '',
    releaseOwned: false,
    rgid,
    title: `Album ${rgid}`,
    ...extra,
});

const none = {
    albumRgids: new Set<string>(),
    artists: new Map<string, string>(),
    shownArtistIds: new Set<string>(),
};
const idleOutside = {
    albums: { state: 'idle' } as Half<Row>,
    artists: { state: 'idle' } as Half<Row>,
};

test('ownedArtistShownOnceByMbid', () => {
    const out = outsideRows(
        { items: [artist('Moth Season', 'm1'), artist('Mothlight Choir', 'm2')], state: 'done' },
        { state: 'idle' },
        {
            albumRgids: new Set(),
            artists: new Map([['mbid:m1', 'lib-1']]),
            shownArtistIds: new Set(['lib-1']),
        },
        PANEL_CAPS,
    );
    assert.equal(out.artists.state, 'done');
    if (out.artists.state === 'done') {
        assert.deepEqual(
            out.artists.items.map((r) => r.title),
            ['Mothlight Choir'],
        );
    }
});

test('ownedAlbumBadges', () => {
    const out = outsideRows(
        { state: 'idle' },
        {
            items: [
                album('a'),
                album('b', { releaseOwned: true }),
                album('c', { releaseAlbumId: 'al-9', releaseOwned: true }),
            ],
            state: 'done',
        },
        none,
        PANEL_CAPS,
    );
    assert.equal(out.albums.state, 'done');
    if (out.albums.state === 'done') {
        assert.deepEqual(
            out.albums.items.map((r) => r.badge),
            ['notInLibrary', 'syncing', 'inLibrary'],
        );
    }
});

test('libraryRgidBeatsReleaseOwned', () => {
    const out = outsideRows(
        { state: 'idle' },
        { items: [album('x', { releaseOwned: false })], state: 'done' },
        { ...none, albumRgids: new Set(['x']) },
        PANEL_CAPS,
    );
    if (out.albums.state !== 'done') throw new Error('expected done');
    assert.equal(out.albums.items[0].badge, undefined);
    assert.equal(out.albums.items[0].ownedInLibrary, true);
});

test('outsideAlwaysAfterOwned', () => {
    const outside = outsideRows(
        { items: [artist('A', 'm1')], state: 'done' },
        { items: [album('a')], state: 'done' },
        none,
        PANEL_CAPS,
    );
    const groups = typeGroups(
        hits({ albums: rows('album', 2), artists: rows('artist', 2) }),
        outside,
        'all',
        'everything',
        PANEL_CAPS,
    );
    for (const g of groups) {
        const flat = [
            ...g.owned.map((r) => ({ r, side: 0 })),
            ...(g.outside.state === 'done' ? g.outside.items.map((r) => ({ r, side: 1 })) : []),
        ];
        const firstOutside = flat.findIndex((x) => x.side === 1);
        const lastOwned = flat.map((x) => x.side).lastIndexOf(0);
        if (firstOutside !== -1) assert.ok(lastOwned < firstOutside, g.type);
    }
});

test('songsHaveNoOutsideHalf', () => {
    const outside = outsideRows(
        { items: [artist('A', 'm1')], state: 'done' },
        { items: [album('a')], state: 'done' },
        none,
        PANEL_CAPS,
    );
    const groups = typeGroups(
        hits({ playlists: rows('playlist', 1), songs: rows('song', 2) }),
        outside,
        'all',
        'everything',
        PANEL_CAPS,
    );
    for (const t of ['songs', 'playlists']) {
        const g = groups.find((x) => x.type === t);
        assert.ok(g);
        assert.equal(g.outside.state, 'idle');
        assert.equal(g.placeholders, 0);
    }
});

test('reservedSlotsWhileLooking', () => {
    const looking = {
        albums: { state: 'looking' } as Half<Row>,
        artists: { state: 'looking' } as Half<Row>,
    };
    const g = typeGroups(hits(), looking, 'all', 'everything', PANEL_CAPS);
    assert.equal(g.find((x) => x.type === 'artists')?.placeholders, 3);
    assert.equal(g.find((x) => x.type === 'albums')?.placeholders, 4);
    const done = {
        albums: { items: [], state: 'done' } as Half<Row>,
        artists: { items: [], state: 'done' } as Half<Row>,
    };
    const g2 = typeGroups(hits(), done, 'all', 'everything', PANEL_CAPS);
    assert.equal(g2.find((x) => x.type === 'artists')?.placeholders, 0);
    assert.equal(g2.find((x) => x.type === 'albums')?.placeholders, 0);
});

test('reservedSlotsHoldHeight', () => {
    // An answer that fills the cap takes exactly the rows the placeholders held.
    const looking = {
        albums: { state: 'looking' } as Half<Row>,
        artists: { state: 'looking' } as Half<Row>,
    };
    for (const caps of [PANEL_CAPS, PAGE_CAPS]) {
        const before = typeGroups(hits(), looking, 'all', 'everything', caps);
        const full = outsideRows(
            {
                items: Array.from({ length: 20 }, (_, i) => artist(`A${i}`, `m${i}`)),
                state: 'done',
            },
            { items: Array.from({ length: 20 }, (_, i) => album(`r${i}`)), state: 'done' },
            none,
            caps,
        );
        const after = typeGroups(hits(), full, 'all', 'everything', caps);
        for (const t of ['artists', 'albums']) {
            const b = before.find((g) => g.type === t)!;
            const a = after.find((g) => g.type === t)!;
            assert.equal(
                a.outside.state === 'done' ? a.outside.items.length : -1,
                b.placeholders,
                t,
            );
        }
    }
});

test('phaseNeedsEveryAnswer', () => {
    const empty: LibraryHalf = { items: hits(), state: 'done' };
    const looking = {
        albums: { state: 'looking' } as Half<Row>,
        artists: { items: [], state: 'done' } as Half<Row>,
    };
    assert.notEqual(searchPhase(empty, looking), 'nothingAnywhere');
    const failed = {
        albums: { state: 'failed' } as Half<Row>,
        artists: { items: [], state: 'done' } as Half<Row>,
    };
    assert.notEqual(searchPhase(empty, failed), 'nothingAnywhere');
    const allEmpty = {
        albums: { items: [], state: 'done' } as Half<Row>,
        artists: { items: [], state: 'done' } as Half<Row>,
    };
    assert.equal(searchPhase(empty, allEmpty), 'nothingAnywhere');
    assert.equal(searchPhase(empty, idleOutside), 'nothingAnywhere');
    assert.equal(searchPhase({ state: 'looking' }, idleOutside), 'typing');
    const found = {
        albums: { items: [row('album', 1)], state: 'done' } as Half<Row>,
        artists: { items: [], state: 'done' } as Half<Row>,
    };
    assert.equal(searchPhase(empty, found), 'nothingInLibrary');
    assert.equal(
        searchPhase({ items: hits({ songs: rows('song', 1) }), state: 'done' }, looking),
        'results',
    );
});

test('scopeLibraryHidesOutside', () => {
    const outside = outsideRows(
        { items: [artist('A', 'm1')], state: 'done' },
        { items: [album('a')], state: 'done' },
        none,
        PANEL_CAPS,
    );
    const groups = typeGroups(
        hits({ artists: rows('artist', 1) }),
        outside,
        'all',
        'library',
        PANEL_CAPS,
    );
    for (const g of groups) {
        assert.equal(g.outside.state, 'idle');
        assert.equal(g.placeholders, 0);
    }
});

test('scopeOutsideKeepsOnlyBadged', () => {
    const outside = outsideRows(
        { state: 'idle' },
        {
            items: [album('a'), album('b', { releaseAlbumId: 'al-1', releaseOwned: true })],
            state: 'done',
        },
        none,
        PANEL_CAPS,
    );
    const groups = typeGroups(
        hits({ albums: rows('album', 2), songs: rows('song', 2) }),
        outside,
        'all',
        'outside',
        PANEL_CAPS,
    );
    assert.deepEqual(
        groups.map((g) => g.type),
        ['artists', 'albums'],
    );
    const albums = groups.find((g) => g.type === 'albums')!;
    assert.equal(albums.owned.length, 0);
    assert.equal(albums.outside.state === 'done' ? albums.outside.items.length : -1, 1);
});

test('playlistsFilteredLocally', () => {
    const list = [
        { id: '1', name: 'Moth songs' },
        { id: '2', name: 'Road trip' },
        { id: '3', name: 'MOTHERBOARD' },
    ];
    assert.deepEqual(
        libraryPlaylistHits(list, ' moth ', 3).map((r) => r.id),
        ['1', '3'],
    );
    assert.equal(libraryPlaylistHits(list, 'moth', 1).length, 1);
    assert.equal(libraryPlaylistHits(list, '', 3).length, 0);
});

test('panelCaps', () => {
    const g = typeGroups(
        hits({ songs: rows('song', 10) }),
        idleOutside,
        'all',
        'everything',
        PANEL_CAPS,
    );
    assert.equal(g.find((x) => x.type === 'songs')?.owned.length, 6);
});

test('failedHalfKeepsItsGroupVisible', () => {
    const failed: Group = {
        outside: { state: 'failed' },
        owned: [],
        placeholders: 0,
        type: 'artists',
    };
    const empty: Group = {
        outside: { items: [], state: 'done' },
        owned: [],
        placeholders: 0,
        type: 'artists',
    };
    const looking: Group = {
        outside: { state: 'looking' },
        owned: [],
        placeholders: 3,
        type: 'artists',
    };
    assert.equal(groupHidden(failed), false);
    assert.equal(groupHidden(empty), true);
    assert.equal(groupHidden(looking), false);
});

test('bothViewsUseTheSameHiddenRule', () => {
    const src = readFileSync(new URL('../components/search-groups.tsx', import.meta.url), 'utf8');
    assert.equal((src.match(/groupHidden\(g\)/g) ?? []).length, 2);
});

test('aScopeOrChipThatLeavesNothingSaysSo', () => {
    const empty: Group = { outside: { state: 'idle' }, owned: [], placeholders: 0, type: 'songs' };
    const full: Group = { ...empty, owned: [row('song', 1)] };
    // "Not in library" with the Songs chip: no group at all, yet the phase is `results`.
    assert.equal(pageHasNothingToDraw('results', []), true);
    assert.equal(pageHasNothingToDraw('results', [empty]), true);
    assert.equal(pageHasNothingToDraw('results', [empty, full]), false);
    // Still typing: the library has not answered, so nothing is not yet the answer.
    assert.equal(pageHasNothingToDraw('typing', []), false);
});

const identity = (artists: [string, string][], shown: string[]) => ({
    albumRgids: new Set<string>(),
    artists: new Map(artists),
    shownArtistIds: new Set(shown),
});

const artistsOf = (out: ReturnType<typeof outsideRows>): Row[] => {
    if (out.artists.state !== 'done') throw new Error('expected done');
    return out.artists.items;
};

test('anOwnedArtistBeyondTheDrawnRowsIsInLibraryByMbid', () => {
    // Four library artists match, three are drawn; the fourth also comes back from MusicBrainz.
    const lib = identity(
        [
            ['mbid:m1', 'l1'],
            ['mbid:m2', 'l2'],
            ['mbid:m3', 'l3'],
            ['mbid:m4', 'l4'],
        ],
        ['l1', 'l2', 'l3'],
    );
    const out = outsideRows(
        {
            items: [artist('A', 'm1'), artist('D', 'm4'), artist('Z', 'm9')],
            state: 'done',
        },
        { state: 'idle' },
        lib,
        PANEL_CAPS,
    );
    const items = artistsOf(out);
    assert.deepEqual(
        items.map((r) => [r.title, r.badge, r.id]),
        [
            ['D', 'inLibrary', 'l4'],
            ['Z', 'notInLibrary', 'm9'],
        ],
    );
    assert.equal(items[0].ownedInLibrary, true);
});

test('anOwnedArtistWithNoMbidIsMatchedByName', () => {
    const lib = identity([['name:kiosk', 'l7']], []);
    const out = outsideRows(
        { items: [artist(' Kiosk ', 'm7')], state: 'done' },
        { state: 'idle' },
        lib,
        PANEL_CAPS,
    );
    const [r] = artistsOf(out);
    assert.equal(r.badge, 'inLibrary');
    assert.equal(r.id, 'l7');
});

test('aDrawnOwnedArtistGetsNoOutsideRow', () => {
    const lib = identity([['mbid:m1', 'l1']], ['l1']);
    const out = outsideRows(
        { items: [artist('A', 'm1')], state: 'done' },
        { state: 'idle' },
        lib,
        PANEL_CAPS,
    );
    assert.deepEqual(artistsOf(out), []);
    const byName = outsideRows(
        { items: [artist('A', 'm1')], state: 'done' },
        { state: 'idle' },
        identity([['name:a', 'l1']], ['l1']),
        PANEL_CAPS,
    );
    assert.deepEqual(artistsOf(byName), []);
});

test('aSameNameWithAnotherMbidIsNotInLibrary', () => {
    // The library's artist has its own MBID, so the name never matches it.
    const lib = identity([['mbid:other', 'l1']], []);
    const out = outsideRows(
        { items: [artist('Kiosk', 'm7')], state: 'done' },
        { state: 'idle' },
        lib,
        PANEL_CAPS,
    );
    assert.equal(artistsOf(out)[0].badge, 'notInLibrary');
});

test('anOwnedAlbumNotDrawnIsInLibraryAndOneWithoutAnIdSyncs', () => {
    const out = outsideRows(
        { state: 'idle' },
        {
            items: [
                album('r1', { releaseAlbumId: 'x', releaseOwned: true }),
                album('r2', { releaseAlbumId: '', releaseOwned: true }),
            ],
            state: 'done',
        },
        none,
        PANEL_CAPS,
    );
    if (out.albums.state !== 'done') throw new Error('expected done');
    assert.deepEqual(
        out.albums.items.map((r) => r.badge),
        ['inLibrary', 'syncing'],
    );
});

test('theOutsideScopeKeepsNoInLibraryRow', () => {
    const outside = {
        albums: { state: 'idle' } as Half<Row>,
        artists: {
            items: [
                row('artist', 1, { badge: 'inLibrary' }),
                row('artist', 2, { badge: 'notInLibrary' }),
            ],
            state: 'done',
        } as Half<Row>,
    };
    const [g] = typeGroups(hits(), outside, 'artists', 'outside', PANEL_CAPS);
    assert.deepEqual(g.outside.state === 'done' ? g.outside.items.map((r) => r.badge) : null, [
        'notInLibrary',
    ]);
});

test('allViewGroupsCutsEachGroupToItsAllCap', () => {
    const many = Array.from({ length: 50 }, (_, i) => row('song', i));
    const few = [row('album', 1), row('album', 2), row('album', 3)];
    const groups = typeGroups(
        { albums: few, artists: [], playlists: [], songs: many },
        { albums: { state: 'idle' }, artists: { state: 'idle' } },
        'all',
        'everything',
        PAGE_CAPS,
    );
    const cut = allViewGroups(groups);
    const songs = cut.find((g) => g.type === 'songs');
    const albums = cut.find((g) => g.type === 'albums');
    assert.equal(songs?.owned.length, ALL_CAPS.songs);
    assert.equal(songs?.more, 42);
    assert.equal(albums?.owned.length, 3);
    assert.equal(albums?.more, 0);
});

test('allViewGroupsCountsOutsideRowsPastTheirCapAndKeepsHiddenGroupsHidden', () => {
    const outsideItems = Array.from({ length: 6 }, (_, i) =>
        row('artist', i, { badge: 'notInLibrary' }),
    );
    const groups = typeGroups(
        hits(),
        { albums: { state: 'idle' }, artists: { items: outsideItems, state: 'done' } },
        'all',
        'everything',
        PAGE_CAPS,
    );
    const cut = allViewGroups(groups);
    const artists = cut.find((g) => g.type === 'artists');
    assert.equal(artists?.outside.state === 'done' ? artists.outside.items.length : -1, 4);
    assert.equal(artists?.more, 2);
    const empty = allViewGroups(
        typeGroups(
            { albums: [], artists: [], playlists: [], songs: [] },
            { albums: { state: 'idle' }, artists: { state: 'idle' } },
            'all',
            'everything',
            PAGE_CAPS,
        ),
    );
    assert.ok(empty.every(groupHidden));
});

test('rowActionsFollowWhatTheLibraryCanPlay', () => {
    assert.equal(rowActions(row('song', 1)), 'playAndSave');
    assert.equal(rowActions(row('album', 1)), 'playAndSave');
    assert.equal(
        rowActions(row('artist', 1, { badge: 'inLibrary', ownedInLibrary: true })),
        'playAndSave',
    );
    assert.equal(rowActions(row('playlist', 1)), 'play');
    assert.equal(rowActions(row('album', 2, { badge: 'notInLibrary' })), 'none');
    assert.equal(rowActions(row('album', 3, { badge: 'syncing' })), 'none');
    assert.equal(rowActions(row('album', 4, { ownedInLibrary: true })), 'none');
});
