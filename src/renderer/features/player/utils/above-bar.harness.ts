import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { offsetAbove } from './above-bar.ts';

/**
 * Walk, 2026-12-24: the equalizer lay over Play, and a message over the equalizer's bands.
 *
 *     node --test src/renderer/features/player/utils/above-bar.harness.ts
 */

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('a_panel_stands_on_the_bar', () => {
    // The button is 33 px under the bar's top edge: the panel's foot is 8 px over that edge.
    assert.equal(offsetAbove({ top: 843 }, { top: 810 }), 41);
    // No bar to stand on (none is drawn): just over the button.
    assert.equal(offsetAbove({ top: 843 }, undefined), 8);
    assert.equal(offsetAbove({ top: 800 }, { top: 810 }), 8);
});

test('every_panel_of_the_player_does', () => {
    for (const file of [
        '../components/more-control.tsx',
        '../../now-playing/components/popover-play-queue.tsx',
    ]) {
        const source = read(file);
        assert.match(source, /const offset = useOffsetAboveBar\(opened, button\);/, file);
        assert.match(source, /\n\s+offset=\{offset\}/, file);
    }
});

test('a_tall_panel_scrolls_inside_itself', () => {
    // At 800x600 Playback options and Autoplay ran past the menu's foot, over the transport.
    assert.match(
        read('../components/more-control.tsx'),
        /<div className=\{styles\.panel\}>\{renderPanel\(view\)\}<\/div>/,
    );
    const css = read('../components/more-control.module.css');
    assert.match(css, /\.panel \{\s+max-height: calc\(80vh - 4\.5rem\);\s+overflow-y: auto;/);
    // The devices' box, whose edge is over its icon, stands on the bar in a narrow window.
    const device = read('../components/device-control.module.css');
    assert.match(
        device,
        /@media \(width <= 1100px\) \{\s+\.box \{\s+bottom: calc\(100% \+ 37px\);/,
    );
});

test('a_message_leaves_the_panels_controls_alone', () => {
    assert.match(read('../components/more-control.tsx'), /dataset\.playerPanel = ''/);
    const css = read('../../../../shared/components/toast/toast.module.css');
    assert.match(css, /:root\[data-player-panel\] & \{\s+top: 48px;\s+bottom: auto;/);
    assert.match(read('../../../app.tsx'), /className=\{toastStyles\.messages\}/);
});

// The window can be 480 px wide (src/main/index.ts), where the bar has no right cluster.
test('the_menu_is_in_the_narrow_bar_too', () => {
    assert.match(read('../components/mobile-playerbar.tsx'), /<MoreControl \/>/);
    const widths = /const WIDTHS[\s\S]*?\n\};/.exec(read('../components/more-control.tsx'))![0];
    // Every panel has a widest width, and none is wider than the window.
    assert.equal(widths.match(/maw: within\(/g)?.length, 5);
    assert.doesNotMatch(widths, /maw: \d/);
    for (const [, px] of widths.matchAll(/miw: (\d+)/g)) assert.ok(Number(px) <= 464, px);
});
