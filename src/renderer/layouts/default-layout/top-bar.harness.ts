import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * Task 5 of the 2026-12-15 fix round:  node --test src/renderer/layouts/default-layout/top-bar.harness.ts
 *
 * Home and Browse are selected with the same look (accent fill, contrast icon, held under hover and
 * focus); Home is 40 px against the icon button's own 32; the side groups are equal columns; text
 * left in the field is dropped when the page changes.
 */

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const topBar = read('./top-bar.module.css');
const searchBox = read('../../features/search/components/search-box.module.css');
const searchBoxSource = read('../../features/search/components/search-box.tsx');

const block = (css: string, selector: string): string => {
    const start = css.indexOf(`${selector} {`);
    assert.notEqual(start, -1, `${selector} has a rule`);
    return css.slice(start, css.indexOf('}', start));
};

const SELECTED = [
    'color: var(--theme-colors-primary-contrast);',
    'background: var(--theme-colors-primary-filled);',
];
const HELD = [
    'color: var(--theme-colors-primary-contrast) !important;',
    'color-mix(in srgb, var(--theme-colors-primary-filled) 88%, white)',
];

test('home and browse share one selected look', () => {
    const pairs: [string, string, string, string][] = [
        [topBar, ".top-bar .home[data-selected='true']", ':is(:hover', 'Home'],
        [searchBox, ".wrap .round[data-selected='true']", ':is(:hover', 'Browse'],
    ];
    for (const [css, selector, held, name] of pairs) {
        const rest = block(css, selector);
        for (const line of SELECTED) assert.ok(rest.includes(line), `${name} selected: ${line}`);
        const heldRule = block(css, `${selector}${held}, :active, :focus-visible)`);
        for (const line of HELD) assert.ok(heldRule.includes(line), `${name} held: ${line}`);
    }
    assert.ok(!/alpha\(var\(--theme-colors-foreground\), 0\.14\)/.test(topBar));
});

test('home is 40 px under a selector as deep as the icon button size rule', () => {
    const rule = block(topBar, '.top-bar .home');
    assert.match(rule, /width: 40px/);
    assert.match(rule, /height: 40px/);
    assert.match(block(searchBox, '.wrap .round'), /width: 28px/);
});

test('the side groups are equal columns around the centred field', () => {
    assert.match(topBar, /grid-template-columns: 1fr minmax\(0, 568px\) 1fr;/);
    assert.match(block(topBar, '.centre'), /width: 100%;/);
    assert.match(block(searchBox, '.wrap'), /flex: 1 1 520px;/);
});

test('leftover field text goes when the page changes', () => {
    assert.match(searchBoxSource, /if \(!onPage\) setText\(''\);\s*\}, \[onPage, pathname\]\)/);
    assert.match(searchBoxSource, /navigate\(path\);\s*setText\(''\);/);
});
