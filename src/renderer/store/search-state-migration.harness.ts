import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { dropCommandPalette } from './search-state-migration.ts';

/**
 * App store v7 (review minor 8): the palette's state goes, the search page's arrives, and the store's
 * `migrate` runs the step for any older version.
 *
 *     node --test src/renderer/store/search-state-migration.harness.ts
 */

test('paletteStateGoesAndSearchStateArrives', () => {
    const out = dropCommandPalette({
        commandPalette: { open: true },
        commandPaletteSearchSectionsExpanded: true,
        sidebar: { collapsed: false },
    });
    assert.deepEqual(out, {
        recentSearches: [],
        searchView: 'rows',
        sidebar: { collapsed: false },
    });
});

test('theStoreRunsTheStepBelowVersionSeven', () => {
    const src = readFileSync(new URL('./app.store.ts', import.meta.url), 'utf8');
    assert.match(src, /version < 7\) \{[^}]*state = dropCommandPalette\(state\)/);
    assert.match(src, /version: 7,/);
});
