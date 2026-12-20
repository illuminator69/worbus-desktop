import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * B-461: the detail pages' hero buttons (Play, the labelled buttons) react to the pointer as the
 * fork's chips do (B-293): the shared `chip.module.css` overlay, a layer in the button's own
 * `::after`. The outline variants draw their outline as an inset box-shadow in `hero-actions`; the
 * overlay replaces neither the background nor the box-shadow, so the outline survives a hover.
 *
 *     node --test src/renderer/features/shared/components/hero-actions-hover.harness.ts
 */

const tsx = readFileSync(new URL('./hero-actions.tsx', import.meta.url), 'utf8');
const chip = readFileSync(
    new URL('../../../../shared/components/chip/chip.module.css', import.meta.url),
    'utf8',
);

test('every_hero_button_and_play_wear_the_shared_chip_overlay', () => {
    assert.match(tsx, /import chipStyles from '\/@\/shared\/components\/chip\/chip\.module\.css'/);
    // Play and the three places a labelled button is drawn (menu target, link, button).
    assert.equal((tsx.match(/clsx\(chipStyles\.chip, styles\.button\)/g) ?? []).length, 3);
    assert.equal((tsx.match(/clsx\(chipStyles\.chip, styles\.play\)/g) ?? []).length, 1);
    assert.doesNotMatch(tsx, /className=\{styles\.(button|play)\}/);
});

test('the_overlay_keeps_the_outline', () => {
    // The chip class paints only `::after` and a custom property, never the host's box-shadow.
    const rules = [...chip.matchAll(/\.chip[^{]*\{([^}]*)\}/g)].map((m) => m[1]).join('\n');
    assert.doesNotMatch(rules, /box-shadow/);
});

test('the_outline_variants_tint_on_hover_in_any_scheme', () => {
    // B-461: not white (the chip overlay is white 5%, invisible on a light page).
    const css = readFileSync(new URL('./hero-actions.module.css', import.meta.url), 'utf8');
    assert.match(
        css,
        /\[data-variant='outline'\]:not\(:disabled\):hover\s*\{\s*background: alpha\(var\(--theme-colors-foreground\)/,
    );
    assert.match(
        css,
        /\[data-variant='accent-outline'\]:not\(:disabled\):hover\s*\{\s*background: alpha\(var\(--theme-colors-primary\)/,
    );
});

test('the_surface_buttons_tint_on_hover_with_the_text_colour', () => {
    // B-601: the chip's black 10% hover overlay is invisible on a dark surface; Play stays accent.
    const css = readFileSync(new URL('./hero-actions.module.css', import.meta.url), 'utf8');
    assert.match(
        css,
        /\[data-variant='filled'\]:not\(:disabled, :focus-visible\):hover\s*\{\s*--chip-overlay: alpha\(var\(--theme-colors-foreground\)/,
    );
});
