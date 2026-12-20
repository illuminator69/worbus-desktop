import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * B-603: a not-owned album's faded cover (`.cover.unowned`) regains its colour under the pointer
 * and on keyboard focus, instead of only getting darker under the item card's hover shade.
 *
 *     node --test src/renderer/features/discover/unowned-hover.harness.ts
 */

const css = readFileSync(new URL('./components/discover-row.module.css', import.meta.url), 'utf8');
const tsx = readFileSync(new URL('./components/discover-tile.tsx', import.meta.url), 'utf8');

test('the_unowned_cover_returns_to_full_colour_on_hover_and_focus', () => {
    assert.match(
        css,
        /\.shade:hover \.cover\.unowned,\s*\.shade\[data-touched\] \.cover\.unowned,\s*\.wrapper:focus-within \.cover\.unowned\s*\{\s*opacity: 1;/,
    );
    assert.match(css, /\.cover\.unowned\s*\{[^}]*transition: opacity 0\.2s ease-in-out;/);
});

test('the_unowned_tile_keeps_only_a_light_hover_shade_and_its_dashed_border', () => {
    // The owner's ruling of 2026-12-16: a light shade stays (the card's own is 0.7 dark / 0.5 light).
    assert.match(
        css,
        /\.shade\.shade-unowned:hover,\s*\.shade\.shade-unowned\[data-touched\]\s*\{\s*@mixin dark\s*\{\s*&::before\s*\{\s*opacity: 0\.2;[^]*?@mixin light\s*\{\s*&::before\s*\{\s*opacity: 0\.15;/,
    );
    assert.match(tsx, /\[styles\.shadeUnowned\]: isUnowned && !cover/);
    assert.match(css, /\.cover\.unowned\s*\{\s*border: 1px dashed/);
});

test('a_touched_tile_answers_as_the_pointer_does', () => {
    // I-085: a finger has no hover, so the tile it last touched carries [data-touched] (helpers/touched.ts
    // sets it on the nearest data-touch-scope) and gets the same colour and light shade.
    assert.match(tsx, /data-touch-scope="discover-tile"/);
});
