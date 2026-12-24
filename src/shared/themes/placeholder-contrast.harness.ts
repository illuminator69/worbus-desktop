import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * Walk, 2026-12-24: a field's placeholder was hard to read, in the light theme and then in the dark.
 *
 *     node --test src/shared/themes/placeholder-contrast.harness.ts
 */

type Rgb = [number, number, number];

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

const css = read('../styles/global.css');

const role = (theme: string, name: string): Rgb =>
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

// The dark theme takes its roles from the defaults.
for (const [mode, file] of [
    ['light', './default-light/default-light.ts'],
    ['dark', './default.ts'],
]) {
    test(`a_placeholder_reads_on_its_field_in_the_${mode}_theme`, () => {
        const theme = read(file);
        const root = new RegExp(`@mixin ${mode}-root \\{([\\s\\S]*?)\\n {4}\\}`).exec(css)![1];
        const share =
            /--mantine-color-placeholder: color-mix\(\s*in srgb,\s*var\(--theme-colors-surface-foreground\) (\d+)%,\s*transparent/.exec(
                root,
            );
        assert.ok(share, `the ${mode} theme sets the placeholder`);
        const part = Number(share[1]) / 100;
        const text = role(theme, 'surface-foreground');
        for (const name of ['surface', 'background']) {
            const field = role(theme, name);
            const drawn = text.map((c, i) => c * part + field[i] * (1 - part)) as Rgb;
            assert.ok(contrast(drawn, field) >= 4.5, String(contrast(drawn, field)));
            // Still told apart from what is typed.
            assert.ok(contrast(text, field) / contrast(drawn, field) > 1.4);
        }
    });
}
