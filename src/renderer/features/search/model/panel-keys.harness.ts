import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { panelKeys } from './panel-keys.ts';

/**
 * The quick panel's keyboard (Task D3): a highlight that moves over real rows only, Enter that opens
 * the highlighted row or the page, Esc that closes and then clears. The highlight is a row KEY, so a
 * late arrival above it moves nothing.
 *
 *     node --test src/renderer/features/search/model/panel-keys.harness.ts
 */

const rows = (...spec: [string, boolean][]) =>
    spec.map(([key, selectable]) => ({ key, selectable }));

test('downSkipsPlaceholders', () => {
    const r = rows(['a', true], ['ph1', false], ['ph2', false], ['b', true]);
    assert.equal(panelKeys({ highlighted: 'a', rows: r }, 'ArrowDown', 0).highlighted, 'b');
    assert.equal(panelKeys({ highlighted: 'b', rows: r }, 'ArrowUp', 0).highlighted, 'a');
    assert.equal(panelKeys({ highlighted: null, rows: r }, 'ArrowDown', 0).highlighted, 'a');
    // Down on the last real row stays; Up from the first returns to the field.
    assert.equal(panelKeys({ highlighted: 'b', rows: r }, 'ArrowDown', 0).highlighted, 'b');
    assert.equal(panelKeys({ highlighted: 'a', rows: r }, 'ArrowUp', 0).highlighted, null);
});

test('enterWithNoneOpensPage', () => {
    const r = rows(['a', true]);
    assert.equal(panelKeys({ highlighted: null, rows: r }, 'Enter', 0).action, 'openPage');
    assert.equal(panelKeys({ highlighted: 'gone', rows: r }, 'Enter', 0).action, 'openPage');
    assert.equal(panelKeys({ highlighted: 'a', rows: r }, 'Enter', 0).action, 'open');
});

test('escClosesThenClears', () => {
    const r = rows(['a', true]);
    assert.equal(panelKeys({ highlighted: 'a', rows: r }, 'Escape', 0).action, 'close');
    assert.equal(panelKeys({ highlighted: null, rows: r }, 'Escape', 1).action, 'clear');
});

test('highlightKeptById', () => {
    const before = rows(['a', true], ['b', true]);
    const after = rows(['new', true], ['a', true], ['b', true]);
    const s1 = panelKeys({ highlighted: 'b', rows: before }, 'Enter', 0);
    const s2 = panelKeys({ highlighted: 'b', rows: after }, 'Enter', 0);
    assert.equal(s1.highlighted, 'b');
    assert.equal(s2.highlighted, 'b');
    // Moving on from the kept key goes by the NEW order, not an index.
    assert.equal(panelKeys({ highlighted: 'a', rows: after }, 'ArrowUp', 0).highlighted, 'new');
});

test('noPaletteLeft', () => {
    const root = fileURLToPath(new URL('../../../../', import.meta.url));
    const found: string[] = [];
    const walk = (dir: string) => {
        for (const name of readdirSync(dir)) {
            const p = join(dir, name);
            if (statSync(p).isDirectory()) walk(p);
            else if (/\.(ts|tsx)$/.test(name) && !name.endsWith('.harness.ts')) {
                const src = readFileSync(p, 'utf8');
                if (/from ['"][^'"]*(command-palette|cmdk)['"]/.test(src)) found.push(p);
            }
        }
    };
    walk(root);
    assert.deepEqual(found, []);
});
