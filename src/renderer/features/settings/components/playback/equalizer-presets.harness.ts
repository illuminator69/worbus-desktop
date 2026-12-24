import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { PRESET_PREAMP, presetGains, presetGroups, presetOf } from './equalizer-presets.ts';

/**
 * Walk, 2026-12-24: the preset field said "Select preset" whatever was chosen, and one's own presets
 * came after fifteen built-in ones.
 *
 *     node --test src/renderer/features/settings/components/playback/equalizer-presets.harness.ts
 */

const words = { builtIn: 'Built-in', own: 'Custom' };
const flat = Array(12).fill(0);

test('the_field_shows_the_preset_the_bands_are', () => {
    const rock = presetGains('built-in:Rock', {})!;
    assert.equal(presetOf(rock, PRESET_PREAMP, {}), 'built-in:Rock');
    assert.equal(presetOf(flat, PRESET_PREAMP, {}), 'built-in:Flat');
    // One band moved by hand: the placeholder again.
    assert.equal(presetOf([rock[0] + 0.5, ...rock.slice(1)], PRESET_PREAMP, {}), null);
    assert.equal(
        presetOf([9, ...flat.slice(1)], PRESET_PREAMP, { Mine: [9, ...flat.slice(1)] }),
        'own:Mine',
    );
    // A preset saved with fewer bands is applied with the rest at 0, and read the same way.
    assert.equal(presetOf([1, 2, ...flat.slice(2)], PRESET_PREAMP, { Short: [1, 2] }), 'own:Short');
    // Something else under the key never breaks the field.
    assert.equal(
        presetOf([7, ...flat.slice(1)], PRESET_PREAMP, { Bad: null as unknown as number[] }),
        null,
    );
});

// Review, 2026-12-24: a preset sets the pre-amp as well, and was still named after it was moved.
test('no_preset_is_named_while_the_preamp_is_not_the_presets', () => {
    const rock = presetGains('built-in:Rock', {})!;
    assert.equal(presetOf(rock, 6, {}), null);
    assert.equal(presetOf(flat, -3, { Mine: flat }), null);
    assert.equal(presetOf(rock, 0, {}), 'built-in:Rock');
});

test('your_own_presets_come_first', () => {
    assert.deepEqual(
        presetGroups({ Mine: flat }, words).map((group) => group.group),
        ['Custom', 'Built-in'],
    );
    assert.deepEqual(
        presetGroups({}, words).map((group) => group.group),
        ['Built-in'],
    );
});

test('a_preset_named_like_a_built_in_is_its_own', () => {
    const own = { Rock: [1, ...flat.slice(1)] };
    const values = presetGroups(own, words).flatMap((group) => group.items.map((i) => i.value));
    // The select throws on two options with one value.
    assert.equal(new Set(values).size, values.length);
    assert.deepEqual(presetGains('own:Rock', own), own.Rock);
    assert.notDeepEqual(presetGains('built-in:Rock', own), own.Rock);
});

test('both_places_draw_the_one_field', () => {
    const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
    assert.match(read('./eq-settings.tsx'), /<EqPresets eq=\{eq\} \/>/);
    assert.match(read('../../../player/components/equalizer-panel.tsx'), /<EqPresets eq=\{eq\}/);
    assert.match(read('./equalizer-parts.tsx'), /value=\{presetOf\(/);
});
