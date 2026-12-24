import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * B-456 (the stage 2 desktop walk, 2026-11-14):  node --test src/renderer/icon-button-names.harness.ts
 *
 * An icon-only button with no name is "button" to a screen reader. B-197 named the shared ActionIcon
 * by its tooltip, which missed two kinds: `PlayerButton` wraps its own Tooltip and never handed the
 * label to the ActionIcon inside (the player bar's buttons, the radio Stop among them), and the item
 * list's cells (the "…", the heart, the expand chevron: every table, the side queue included) have no
 * tooltip at all.
 *
 * The scan: every `<ActionIcon` and `<PlayerButton` in the renderer names itself (`aria-label=`), or
 * has a tooltip (which names it), or spreads props a caller names. The ones still unnamed when this
 * was written are counted per file below: the count may only go down (lower it when you name one),
 * and a file not listed may have none. (Fix round 2026-12-16: all named, the table is empty.)
 */

const ROOT = new URL('./', import.meta.url);
const read = (rel: string) => readFileSync(new URL(rel, ROOT), 'utf8');

const STILL_UNNAMED: Record<string, number> = {};

/** The opening tag starting at `i` (`<Name ... >`), braces respected. */
const openingTag = (src: string, i: number) => {
    let depth = 0;
    for (let j = i + 1; j < src.length; j++) {
        const c = src[j];
        if (c === '{') depth++;
        else if (c === '}') depth--;
        else if (c === '>' && depth === 0 && src[j - 1] !== '=') return src.slice(i, j + 1);
    }
    return src.slice(i);
};

const unnamedByFile = () => {
    const out: Record<string, number> = {};
    for (const rel of readdirSync(ROOT, { recursive: true }) as string[]) {
        if (!rel.endsWith('.tsx')) continue;
        const src = read(rel);
        for (const m of src.matchAll(/<(ActionIcon|PlayerButton)\b/g)) {
            const tag = openingTag(src, m.index);
            if (!/\baria-label=|\btooltip=|\{\.\.\./.test(tag)) out[rel] = (out[rel] ?? 0) + 1;
        }
    }
    return out;
};

test('no_new_unnamed_icon_button', () => {
    const found = unnamedByFile();
    const over = Object.entries(found)
        .filter(([file, n]) => n > (STILL_UNNAMED[file] ?? 0))
        .map(([file, n]) => `${file}: ${n} unnamed (allowed ${STILL_UNNAMED[file] ?? 0})`);
    assert.deepEqual(over, [], 'an icon button with no aria-label and no tooltip');
    const under = Object.entries(STILL_UNNAMED)
        .filter(([file, n]) => (found[file] ?? 0) < n)
        .map(([file, n]) => `${file}: ${found[file] ?? 0} now, listed ${n}`);
    assert.deepEqual(under, [], 'named one: lower its count in STILL_UNNAMED');
});

test('the_player_button_is_named_by_its_tooltip', () => {
    const src = read('features/player/components/player-button.tsx');
    const body = src.slice(
        src.indexOf('export const PlayerButton'),
        src.indexOf('interface PlayButtonProps'),
    );
    assert.match(body, /aria-label=\{iconButtonName\(rest\['aria-label'\], tooltip\.label\)\}/);
});

test('the_list_cells_name_their_buttons', () => {
    for (const file of [
        'components/item-list/item-table-list/columns/actions-column.tsx',
        'components/item-list/item-detail-list/columns/actions-column.tsx',
    ]) {
        const src = read(file);
        assert.match(src, /aria-label=\{t\('action\.moreOptions'\)\}/, file);
        assert.match(src, /aria-haspopup="menu"/, file);
    }
    for (const file of [
        'components/item-list/item-table-list/columns/favorite-column.tsx',
        'components/item-list/item-detail-list/columns/favorite-column.tsx',
        'components/item-list/item-table-list/album-group-controls.tsx',
    ]) {
        const src = read(file);
        assert.match(src, /'action\.removeFromFavorites' : 'action\.addToFavorites'/, file);
        assert.match(src, /aria-pressed=/, file);
    }
    const en = JSON.parse(readFileSync(new URL('../i18n/locales/en.json', ROOT), 'utf8'));
    assert.equal(typeof en.action.moreOptions, 'string', 'a common "More options" string');
});

test('a_label_that_names_a_state_follows_the_state', () => {
    // B-456 (fix round review): the album page's heart names what a press does, and the mobile
    // fullscreen shuffle and repeat say their state in the words the player bar already uses.
    const album = read('features/albums/routes/dummy-album-detail-route.tsx');
    assert.doesNotMatch(album, /aria-label=\{t\('action\.addToFavorites'\)\}/);
    assert.match(album, /removeFromFavorites/);
    const mobile = read('features/player/components/mobile-fullscreen-player-bottom-controls.tsx');
    assert.match(mobile, /t\('player\.shuffle', \{ context: 'off' \}\)/);
    assert.match(mobile, /t\('player\.repeat', \{ context: 'off' \}\)/);
    assert.match(mobile, /t\('player\.repeat', \{ context: 'one' \}\)/);
    const visualizer = read(
        'features/visualizer/components/audiomotionanalyzer/visualizer-settings-form.tsx',
    );
    assert.doesNotMatch(visualizer, /aria-label=\{t\('action\.openLink'\)\}/);
});

test('buttons_whose_tooltip_is_not_text_name_themselves', () => {
    // B-456 (the lane D walk, 2026-12-16): the player bar's Previous and Next have an element for a
    // tooltip and the volume's is a number: none of them gave the button a name; nor did the sticky
    // header bar's round Play (DefaultPlayButton).
    const center = read('features/player/components/center-controls.tsx');
    assert.match(center, /aria-label=\{t\('player\.previous'\)\}/);
    assert.match(center, /aria-label=\{t\('player\.next'\)\}/);
    const volume = read('features/player/components/volume-group.tsx');
    assert.match(volume, /aria-label=\{muted \? t\('player\.muted'\) : t\('player\.mute'\)\}/);
    const play = read('features/shared/components/play-button.tsx');
    assert.match(play, /aria-label=\{t\('player\.play'\)\}/);
});

test('a_button_that_spreads_file_button_props_names_itself', () => {
    // The scan above lets `{...props}` pass as "a caller names it"; FileButton's props carry no name
    // (found in the 2026-12-16 walk: the artist header's upload button read as "button").
    for (const rel of readdirSync(ROOT, { recursive: true }) as string[]) {
        if (!rel.endsWith('.tsx')) continue;
        const src = read(rel);
        for (const m of src.matchAll(/<FileButton\b/g)) {
            const end = src.indexOf('</FileButton>', m.index);
            const body = src.slice(m.index, end);
            assert.match(body, /aria-label=/, `${rel}: a FileButton's button has no name`);
        }
    }
});

// Walk, 2026-12-24: the queue panel's "..." button and its search field said nothing. The scan above
// passes a component that spreads its caller's props, and neither caller named it.
test('the_queue_panels_menu_and_search_have_names', () => {
    const more = read('features/shared/components/more-button.tsx');
    // Before the spread, so a caller may still say something better.
    assert.match(more, /aria-label=\{t\('action\.moreOptions'\)\}[\s\S]*\{\.\.\.props\}/);
    const search = read('features/shared/components/search-input.tsx');
    assert.match(search, /<TextInput\s+aria-label=\{t\('common\.search'\)\}[\s\S]*\{\.\.\.props\}/);
});
