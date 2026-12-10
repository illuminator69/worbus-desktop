import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
    HOME_ORDER_V43,
    homeFeatureShouldTurnOff,
    migrateHomeItems,
    OLD_DEFAULT_HOME_ORDER,
    removeBrowseRows,
    REMOVED_HOME_ITEMS,
    V38_DEFAULT_HOME_ORDER,
} from './home-items-migration.ts';

const NEW_DEFAULT_HOME_ORDER = V38_DEFAULT_HOME_ORDER;
const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

/**
 * F5:  node --test src/renderer/store/home-items-migration.harness.ts
 *
 * Settings version 38: Home's rows get the redesign's order and four new rows; a customised order is kept.
 */

const rows = (ids: readonly string[], disabled: string[] = []) =>
    ids.map((id) => ({ disabled: disabled.includes(id), id }));

test('theOldDefaultBecomesTheNewDefault', () => {
    assert.deepEqual(migrateHomeItems(rows(OLD_DEFAULT_HOME_ORDER)), rows(NEW_DEFAULT_HOME_ORDER));
});

test('theOldDefaultKeepsItsDisabledRow', () => {
    assert.deepEqual(
        migrateHomeItems(rows(OLD_DEFAULT_HOME_ORDER, ['recentlyReleased'])),
        rows(NEW_DEFAULT_HOME_ORDER, ['recentlyReleased']),
    );
});

test('aCustomisedOrderIsKeptAndGainsTheFourNewRows', () => {
    const stored = [
        { disabled: false, id: 'mostPlayed' },
        { disabled: true, id: 'recentlyAdded' },
        { disabled: false, id: 'genres' },
    ];
    assert.deepEqual(migrateHomeItems(stored), [
        ...stored,
        ...rows(['fresh', 'mixes', 'rediscovery', 'similarArtists']),
    ]);
});

test('duplicatesAreDroppedFirstWins', () => {
    const stored = [
        { disabled: true, id: 'genres' },
        { disabled: false, id: 'genres' },
        { disabled: false, id: 'random' },
    ];
    assert.deepEqual(migrateHomeItems(stored), [
        { disabled: true, id: 'genres' },
        { disabled: false, id: 'random' },
        ...rows(['fresh', 'mixes', 'rediscovery', 'similarArtists']),
    ]);
});

test('anUnknownIdIsKept', () => {
    const migrated = migrateHomeItems([
        { disabled: false, id: 'mostPlayed' },
        { disabled: false, id: 'somethingNew' },
    ]);
    assert.deepEqual(
        migrated.map((r) => r.id),
        ['mostPlayed', 'somethingNew', 'fresh', 'mixes', 'rediscovery', 'similarArtists'],
    );
});

test('nothingStoredGivesTheNewDefault', () => {
    assert.deepEqual(migrateHomeItems(undefined), rows(NEW_DEFAULT_HOME_ORDER));
    assert.deepEqual(migrateHomeItems([]), rows(NEW_DEFAULT_HOME_ORDER));
});

test('migratingTwiceChangesNothing', () => {
    const once = migrateHomeItems(rows(OLD_DEFAULT_HOME_ORDER));
    assert.deepEqual(migrateHomeItems(once), once);
    const custom = migrateHomeItems([{ disabled: false, id: 'genres' }]);
    assert.deepEqual(migrateHomeItems(custom), custom);
});

test('homeFeatureTurnsOffOnlyForTheDefaultPair', () => {
    assert.equal(homeFeatureShouldTurnOff({ homeFeature: true, homeFeatureStyle: 'single' }), true);
    assert.equal(
        homeFeatureShouldTurnOff({ homeFeature: true, homeFeatureStyle: 'multiple' }),
        false,
    );
    assert.equal(
        homeFeatureShouldTurnOff({ homeFeature: false, homeFeatureStyle: 'single' }),
        false,
    );
    assert.equal(homeFeatureShouldTurnOff({}), false);
});

/**
 * D10 (search/Browse round): settings version 43. Fresh and Similar artists are Browse's now: the
 * untouched default Home loses them, a customised Home keeps them and keeps drawing them.
 */

test('defaultLosesBrowseRows', () => {
    assert.deepEqual(removeBrowseRows(rows(V38_DEFAULT_HOME_ORDER)), rows(HOME_ORDER_V43));
    assert.deepEqual([...REMOVED_HOME_ITEMS], ['fresh', 'similarArtists']);
    for (const id of REMOVED_HOME_ITEMS) assert.ok(!HOME_ORDER_V43.includes(id as never));
    assert.equal(HOME_ORDER_V43.length, V38_DEFAULT_HOME_ORDER.length - 2);
    // The default's other switches survive the step.
    assert.deepEqual(
        removeBrowseRows(rows(V38_DEFAULT_HOME_ORDER, ['random', 'fresh'])),
        rows(HOME_ORDER_V43, ['random']),
    );
});

test('v38OutputUnchanged', () => {
    assert.deepEqual(
        migrateHomeItems(rows(OLD_DEFAULT_HOME_ORDER)).map((r) => r.id),
        [
            'recentlyAdded',
            'fresh',
            'mixes',
            'rediscovery',
            'recentlyPlayed',
            'mostPlayed',
            'random',
            'recentlyReleased',
            'similarArtists',
            'playlists',
            'genres',
        ],
    );
});

test('customisedKeepsLayout', () => {
    const custom = [
        { disabled: false, id: 'mostPlayed' },
        { disabled: true, id: 'fresh' },
        { disabled: false, id: 'similarArtists' },
        { disabled: false, id: 'genres' },
    ];
    assert.deepEqual(removeBrowseRows(custom), custom);
    // A customised Home that holds the two rows still draws them.
    const home = read('../features/home/routes/home-route.tsx');
    assert.match(home, /\[HomeItem\.FRESH\]: \{ discoverId: 'fresh'/);
    assert.match(home, /\[HomeItem\.SIMILAR_ARTISTS\]: \{/);
});

test('removingTwiceChangesNothing', () => {
    const once = removeBrowseRows(rows(V38_DEFAULT_HOME_ORDER));
    assert.deepEqual(removeBrowseRows(once), once);
});

test('importOldSettingsParses', () => {
    // An imported old file runs the migration chain (`migrateSettings`), the enum keeps both ids, and
    // the version-43 step is wired in.
    const store = read('./settings.store.ts');
    assert.match(store, /version < 43[\s\S]*?removeBrowseRows\(/);
    assert.match(store, /version: 43,/);
    assert.match(store, /HOME_ORDER_V43\.map\(/);
    assert.match(store, /FRESH = 'fresh'/);
    assert.match(store, /SIMILAR_ARTISTS = 'similarArtists'/);
});
