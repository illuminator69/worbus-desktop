import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * Walk, 2026-12-24: a field's placeholder was hard to read in the light theme.
 *
 *     node --test src/shared/themes/placeholder-contrast.harness.ts
 */

type Rgb = [number, number, number];

const theme = readFileSync(new URL('./default-light/default-light.ts', import.meta.url), 'utf8');

const role = (name: string): Rgb =>
    new RegExp(`\\b${name}'?: 'rgb\\((\\d+), (\\d+), (\\d+)\\)'`)
        .exec(theme)!
        .slice(1)
        .map(Number) as Rgb;

const luminance = (color: Rgb) => {
    const [r, g, b] = color.map((channel) => {
        const c = channel / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a: Rgb, b: Rgb) => {
    const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (high + 0.05) / (low + 0.05);
};

test('a_placeholder_reads_on_its_field_in_the_light_theme', () => {
    const css = readFileSync(new URL('../styles/global.css', import.meta.url), 'utf8');
    const light = /@mixin light-root \{([\s\S]*?)\n {4}\}/.exec(css)![1];
    const share =
        /--mantine-color-placeholder: color-mix\(\s*in srgb,\s*var\(--theme-colors-surface-foreground\) (\d+)%,\s*transparent/.exec(
            light,
        );
    assert.ok(share, 'the light theme sets the placeholder');
    for (const field of [role('surface'), role('background')]) {
        const drawn = role('surface-foreground').map(
            (channel, i) =>
                (channel * Number(share[1])) / 100 + field[i] * (1 - Number(share[1]) / 100),
        ) as Rgb;
        assert.ok(contrast(drawn, field) >= 4.5, String(contrast(drawn, field)));
    }
    // The dark theme keeps Mantine's own.
    const dark = /@mixin dark-root \{([\s\S]*?)\n {4}\}/.exec(css)![1];
    assert.doesNotMatch(dark, /placeholder/);
});
