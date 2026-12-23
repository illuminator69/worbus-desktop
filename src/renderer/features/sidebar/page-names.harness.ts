import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * One name per page (2026-12-23): a page, the row that leads to it and Home's shelf of it.
 *
 *     node --test src/renderer/features/sidebar/page-names.harness.ts
 */

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
const en = JSON.parse(read('../../../i18n/locales/en.json'));

test('statistics_is_the_page_the_row_names', () => {
    assert.equal(en.page.sidebar.statistics, 'Statistics');
    assert.match(
        read('../listening/routes/listening-route.tsx'),
        /title=\{t\('page\.sidebar\.statistics'\)\}/,
    );
});

test('mixes_have_one_name', () => {
    assert.equal(en.naviConnect.mixes.title, 'Mixes');
    assert.equal(en.page.library.tab.mixes, 'Mixes');
    assert.equal(en.page.home.yourMixes, 'Mixes');
    assert.match(read('../discover/discover-rows.ts'), /id: 'mixes',\s+title: 'Mixes',/);
});

test('autoplay_has_one_name_and_is_not_said_twice', () => {
    assert.equal(en.setting.autoDJ, 'Autoplay');
    for (const [key, value] of Object.entries(en.setting)) {
        if (key.startsWith('autoDJ')) assert.doesNotMatch(String(value), /auto ?dj/i, key);
    }
});
