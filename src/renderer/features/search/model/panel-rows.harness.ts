import assert from 'node:assert/strict';
import test from 'node:test';

import { buildPanelModel, OUTSIDE_RESERVED } from './panel-rows.ts';
import { nothingWasAskedOutside } from './search-model.ts';

/**
 * What the panel says when nothing was found (review minors 5 and 6): the line names what was asked.
 *
 *     node --test src/renderer/features/search/model/panel-rows.harness.ts
 */

const empty = { albums: [], artists: [], playlists: [], songs: [] };
const opts = { artistCap: 3, sound: false };
const kinds = (m: ReturnType<typeof buildPanelModel>) => m.items.map((i) => i.kind);

test('nothingNamesMusicBrainzOnlyWhenItWasAsked', () => {
    const idle = { albums: { state: 'idle' as const }, artists: { state: 'idle' as const } };
    const done = {
        albums: { items: [], state: 'done' as const },
        artists: { items: [], state: 'done' as const },
    };
    assert.equal(nothingWasAskedOutside(idle), false);
    assert.equal(nothingWasAskedOutside(done), true);
    // A short query or no lb-bot: the line speaks of the library only.
    assert.deepEqual(kinds(buildPanelModel({ items: empty, state: 'done' }, idle, opts)), [
        'nothingInLibrary',
        'footer',
    ]);
    assert.deepEqual(kinds(buildPanelModel({ items: empty, state: 'done' }, done, opts)), [
        'nothing',
        'footer',
    ]);
});

test('aFailedLibraryHalfSaysSoInThePanel', () => {
    const idle = { albums: { state: 'idle' as const }, artists: { state: 'idle' as const } };
    const m = buildPanelModel({ state: 'failed' }, idle, opts);
    assert.equal(m.visible, true);
    assert.ok(kinds(m).includes('libraryFailed'));
});

test('theOutsideSectionReservesTwoRowsNotSeven', () => {
    const looking = {
        albums: { state: 'looking' as const },
        artists: { state: 'looking' as const },
    };
    const m = buildPanelModel({ items: empty, state: 'done' }, looking, opts);
    assert.equal(OUTSIDE_RESERVED, 2);
    assert.equal(m.items.filter((i) => i.kind === 'placeholder').length, 2);
    assert.equal(m.outsideLooking, true);
    // One half answered: only the other half keeps its single placeholder.
    const half = {
        albums: { state: 'looking' as const },
        artists: { items: [], state: 'done' as const },
    };
    const h = buildPanelModel({ items: empty, state: 'done' }, half, opts);
    assert.equal(h.items.filter((i) => i.kind === 'placeholder').length, 1);
    assert.equal(h.outsideLooking, true);
});

test('noOutsideHeaderOrPlaceholderWhenBothAnsweredEmpty', () => {
    const done = {
        albums: { items: [], state: 'done' as const },
        artists: { items: [], state: 'done' as const },
    };
    const lib = {
        ...empty,
        songs: [{ id: 's', key: 'song:s', kind: 'song' as const, subtitle: '', title: 'x' }],
    };
    const m = buildPanelModel({ items: lib, state: 'done' }, done, opts);
    assert.equal(m.outsideLooking, false);
    assert.equal(
        m.items.some((i) => i.kind === 'placeholder'),
        false,
    );
    assert.equal(
        m.items.some((i) => i.kind === 'header' && i.label === 'outside'),
        false,
    );
});

test('theLibrarySectionDrawsOnlyTheArtistCap', () => {
    const artists = Array.from({ length: 5 }, (_, i) => ({
        id: `a${i}`,
        key: `artist:a${i}`,
        kind: 'artist' as const,
        subtitle: '',
        title: `A${i}`,
    }));
    const idle = { albums: { state: 'idle' as const }, artists: { state: 'idle' as const } };
    const m = buildPanelModel({ items: { ...empty, artists }, state: 'done' }, idle, opts);
    assert.equal(m.items.filter((i) => i.kind === 'row').length, 3);
});

test('outsideHeaderSaysAlsoInLibraryOnlyWhenEveryOutsideRowIsInTheLibrary', () => {
    const row = (key: string, badge?: 'inLibrary' | 'notInLibrary') => ({
        id: key,
        key,
        kind: 'artist' as const,
        subtitle: '',
        title: key,
        ...(badge ? { badge } : {}),
    });
    const lib = { items: empty, state: 'done' as const };
    const half = (items: ReturnType<typeof row>[]) => ({ items, state: 'done' as const });
    const none = { items: [], state: 'done' as const };
    const header = (a: ReturnType<typeof row>[], b: ReturnType<typeof row>[]) =>
        buildPanelModel(lib, { albums: half(b), artists: half(a) }, opts).outsideHeader;
    assert.equal(header([row('a', 'inLibrary')], [row('b', 'inLibrary')]), 'alsoInLibrary');
    assert.equal(header([row('a', 'inLibrary')], []), 'alsoInLibrary');
    assert.equal(header([row('a', 'inLibrary')], [row('b', 'notInLibrary')]), 'outside');
    assert.equal(header([row('a', 'notInLibrary')], []), 'outside');
    assert.equal(header([], []), 'outside');
    void none;
    // Still looking: no row is drawn yet, so the plain header.
    const looking = {
        albums: { state: 'looking' as const },
        artists: half([row('a', 'inLibrary')]),
    };
    assert.equal(buildPanelModel(lib, looking, opts).outsideHeader, 'outside');
});
