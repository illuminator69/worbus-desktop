import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * B-192 (the command palette's half), carried to the files that replaced the palette: the top bar's
 * field, the quick panel and the search box write no heading, label or placeholder of their own.
 * Everything they say comes from i18n (`naviConnect.search.*`).
 *
 *   node --test src/renderer/features/search/components/search-strings.harness.ts
 */

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const FILES = [
    './quick-panel.tsx',
    './search-box.tsx',
    '../../../layouts/default-layout/top-bar.tsx',
];

test('no_search_heading_or_label_is_a_literal', () => {
    const found: string[] = [];
    for (const file of FILES) {
        const src = read(file);
        for (const m of src.matchAll(/\b(heading|label|placeholder|aria-label)="([^"]+)"/g))
            found.push(`${file}: ${m[0]}`);
    }
    assert.deepEqual(found, []);
});

test('the_keys_exist_in_english', () => {
    const en = JSON.parse(read('../../../../i18n/locales/en.json'));
    const search = en.naviConnect.search;
    for (const key of [
        'placeholder',
        'inLibrary',
        'outside',
        'seeAll',
        'nothing',
        'nothingInLibrary',
        'couldntReach',
        'couldntLoadAlbums',
        'couldntLoadArtists',
        'retry',
        'badgeNotInLibrary',
        'badgeSyncing',
    ]) {
        assert.equal(typeof search[key], 'string', `naviConnect.search.${key}`);
    }
});

test('the_sentences_carry_no_dash', () => {
    const en = JSON.parse(read('../../../../i18n/locales/en.json'));
    for (const [key, value] of Object.entries(en.naviConnect.search)) {
        assert.ok(!String(value).includes('—'), `naviConnect.search.${key} has an em dash`);
    }
});

test('the_old_palette_key_is_gone', () => {
    const en = JSON.parse(read('../../../../i18n/locales/en.json'));
    assert.equal(en.page.appMenu.commandPalette, undefined);
    assert.equal(typeof en.page.appMenu.search, 'string');
});
