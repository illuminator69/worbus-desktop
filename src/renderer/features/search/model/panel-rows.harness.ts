import assert from 'node:assert/strict';
import test from 'node:test';

import { buildPanelModel } from './panel-rows.ts';
import { nothingWasAskedOutside } from './search-model.ts';

/**
 * What the panel says when nothing was found (review minors 5 and 6): the line names what was asked.
 *
 *     node --test src/renderer/features/search/model/panel-rows.harness.ts
 */

const empty = { albums: [], artists: [], playlists: [], songs: [] };
const opts = { outsidePlaceholders: { albums: 0, artists: 0 }, sound: false };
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
