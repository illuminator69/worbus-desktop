import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

/**
 * Task 7 of the 2026-12-15 fix round:  node --test src/renderer/features/browse/model/ownership-words.harness.ts
 *
 * Ownership is spoken in two phrases on Browse, search, Fresh and Discover: "Not in library" and
 * "In your library". The old "Owned" / "Not owned" keys are not used there, and every surface that
 * draws a feed tile draws the one shared badge. Since 2026-12-23 the artist pages, their
 * discography and the album tiles say the same.
 */

const ROOT = path.resolve(import.meta.dirname, '../../../../..');
const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8');

const SURFACES = [
    'src/renderer/features/browse',
    'src/renderer/features/search',
    'src/renderer/features/discover',
    'src/renderer/features/lbbot/routes/lbbot-fresh-route.tsx',
];

const surfaceFiles = (): string[] =>
    execFileSync('git', ['ls-files', ...SURFACES], { cwd: ROOT, encoding: 'utf8' })
        .split('\n')
        .filter((file) => /\.tsx?$/.test(file) && !/\.harness\.ts$/.test(file));

test('no_surface_translates_an_owned_or_not_owned_key', () => {
    const bad: string[] = [];
    for (const file of surfaceFiles()) {
        for (const call of read(file).matchAll(/\bt\(\s*['"`]([^'"`]+)['"`]/g)) {
            if (/(^|\.)(notOwned|owned)$/.test(call[1])) bad.push(`${file}: ${call[1]}`);
        }
    }
    assert.deepEqual(bad, []);
});

test('every_feed_surface_draws_the_shared_badge', () => {
    for (const file of [
        'src/renderer/features/browse/components/feed-grid.tsx',
        'src/renderer/features/discover/components/browse-row.tsx',
        'src/renderer/features/discover/components/fresh-row.tsx',
        'src/renderer/features/discover/components/stack-cards.tsx',
        // Walk, 2026-12-24: a badge of its own, in capitals, along the cover's foot.
        'src/renderer/features/lbbot/routes/lbbot-fresh-route.tsx',
    ]) {
        assert.match(read(file), /components\/ownership-badge'/, `${file} imports ownership-badge`);
    }
});

test('the_words_are_the_two_phrases', () => {
    const en = JSON.parse(read('src/i18n/locales/en.json')) as {
        naviConnect: { browse: Record<string, string> };
    };
    assert.equal(en.naviConnect.browse.notInLibrary, 'Not in library');
    assert.equal(en.naviConnect.browse.inLibrary, 'In your library');
});

test('no_search_or_browse_string_says_in_library_owned_or_not_owned', () => {
    const en = JSON.parse(read('src/i18n/locales/en.json')) as {
        naviConnect: Record<string, Record<string, unknown>>;
    };
    const bad: string[] = [];
    const walk = (node: unknown, trail: string) => {
        if (typeof node === 'string') {
            if (['In library', 'Not owned', 'Owned'].includes(node)) bad.push(`${trail} = ${node}`);
        } else if (node && typeof node === 'object') {
            for (const [k, v] of Object.entries(node)) walk(v, `${trail}.${k}`);
        }
    };
    walk(en.naviConnect.search, 'naviConnect.search');
    walk(en.naviConnect.browse, 'naviConnect.browse');
    assert.deepEqual(bad, []);
});

test('artists_and_albums_have_one_word_for_ownership', () => {
    // The values, not the key names: these screens build their keys from a variable
    // (`pill.${ownership}`), so a search for `.owned` finds nothing and passes.
    const en = JSON.parse(read('src/i18n/locales/en.json')) as {
        naviConnect: {
            albumPage: Record<string, unknown>;
            artistPage: Record<string, unknown>;
            discography: Record<string, Record<string, string>>;
        };
        page: { library: Record<string, unknown> };
    };
    const bad: string[] = [];
    const walk = (node: unknown, trail: string) => {
        if (typeof node === 'string') {
            if (/^(missing|not owned|owned|partly owned)$/i.test(node)) bad.push(trail);
        } else if (node && typeof node === 'object') {
            for (const [k, v] of Object.entries(node)) walk(v, `${trail}.${k}`);
        }
    };
    walk(en.naviConnect.discography, 'discography');
    walk(en.naviConnect.artistPage, 'artistPage');
    walk(en.page.library, 'library');
    // A track of an album is missing; an album or an artist is not in the library.
    const { trackMissing, ...album } = en.naviConnect.albumPage;
    walk(album, 'albumPage');
    assert.deepEqual(bad, []);
    assert.equal(trackMissing, 'Missing');
    assert.match(
        read('src/renderer/features/lbbot/components/album-tracklist.tsx'),
        /naviConnect\.albumPage\.trackMissing/,
    );

    const { own, pill } = en.naviConnect.discography;
    assert.equal(own.owned, 'In your library');
    assert.equal(own.partly, 'Partly in your library');
    assert.equal(own.missing, 'Not in library');
    assert.equal(pill.owned, own.owned);
    assert.equal(pill.missing, own.missing);
});
