import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { deletePreset, parsePresets, savePreset, subscribePresets } from './custom-presets.ts';

/**
 * The equalizer is drawn twice, in the player's menu and in Settings, over one stored list:
 *   node --test src/renderer/features/settings/components/playback/custom-presets.harness.ts
 */

const KEY = 'feishin_eq_custom_presets';

const memory = () => {
    const map = new Map<string, string>();
    return {
        getItem: (key: string) => map.get(key) ?? null,
        setItem: (key: string, value: string) => void map.set(key, value),
    };
};

test('a_save_adds_to_what_is_stored_now', () => {
    const storage = memory();
    savePreset(KEY, 'From settings', [1], storage);
    // Another copy wrote since: neither erases the other's.
    storage.setItem(KEY, JSON.stringify({ 'From settings': [1], 'From the menu': [2] }));
    savePreset(KEY, 'Third', [3], storage);
    assert.deepEqual(parsePresets(storage.getItem(KEY)), {
        'From settings': [1],
        'From the menu': [2],
        Third: [3],
    });
    deletePreset(KEY, 'From settings', storage);
    assert.deepEqual(parsePresets(storage.getItem(KEY)), { 'From the menu': [2], Third: [3] });
});

test('both_copies_hear_a_write', () => {
    const storage = memory();
    let heard = 0;
    const stops = [subscribePresets(() => (heard += 1)), subscribePresets(() => (heard += 1))];
    savePreset(KEY, 'A', [1], storage);
    assert.equal(heard, 2);
    deletePreset(KEY, 'A', storage);
    assert.equal(heard, 4);
    stops.forEach((stop) => stop());
    savePreset(KEY, 'B', [1], storage);
    assert.equal(heard, 4);
});

test('an_unreadable_list_is_an_empty_one', () => {
    assert.deepEqual(parsePresets(null), {});
    assert.deepEqual(parsePresets('{'), {});
    assert.deepEqual(parsePresets('null'), {});
});

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('the_panel_stays_open_and_follows_the_settings', () => {
    const panel = read('../../../player/components/equalizer-panel.tsx');
    // A dropdown in a portal is outside the menu: picking from it would close the menu.
    assert.match(panel, /<EqPresets[^>]*withinPortal=\{false\}/);
    assert.doesNotMatch(panel, /SettingsSection|SettingsOptions/);
    for (const src of [panel, read('./eq-settings.tsx')]) {
        assert.doesNotMatch(src, /defaultChecked/);
    }
});
