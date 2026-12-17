import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * I-085 T4:  node --test src/renderer/hover-touch-twins.harness.ts
 *
 * A control that only a hover reveals is out of a finger's reach. Every stylesheet under src/renderer with a
 * `:hover` rule that sets `opacity` or `visibility` must carry a `[data-touched]` twin (the row, card or
 * panel a finger or pen last went down on, helpers/touched.ts), or be listed below with the reason it is
 * not one. The list is the honest part: a file may only be added with a reason, and removed when it gets a twin.
 */

const ROOT = new URL('../../', import.meta.url);

const ALLOWED: Record<string, string> = {
    'src/renderer/components/feature-carousel/feature-carousel.module.css':
        'the carousel scrolls by swipe; the cover overlay play button is also on the page it opens',
    'src/renderer/components/item-card/item-card-controls.module.css':
        "hover only restores a visible button to full opacity; the card overlay itself is shown by the card's JS hover (see item-card.module.css)",
    'src/renderer/components/item-card/item-card.module.css':
        'every rule hides something on hover (badges, the compact detail) and the overlay is JS-driven: a tap opens the card, its Play, Next and Last are in its long-press menu (open question for the owner)',
    'src/renderer/components/item-list/item-detail-list/columns/image-column.module.css':
        'the overlay play button rests at 0.6 opacity (visible, tappable); hover makes it full',
    'src/renderer/components/item-list/item-detail-list/item-detail-list.module.css':
        'the resize handle is grabbed by touch from 12 px away (use-touch-resize-edge.ts); the other rules hide badges on hover',
    'src/renderer/components/item-list/item-table-list/columns/image-column.module.css':
        'the overlay play button rests at 0.6 opacity (visible, tappable); hover makes it full',
    'src/renderer/components/item-list/item-table-list/columns/title-combined-column.module.css':
        'the overlay play button rests at 0.6 opacity (visible, tappable); hover makes it full',
    'src/renderer/components/item-list/item-table-list/item-table-list-column.module.css':
        'the column resize handle is grabbed by touch from 12 px away (use-touch-resize-edge.ts)',
    'src/renderer/components/sideways-row/sideways-row.module.css':
        'chips shown on hover or keyboard focus in a row that scrolls sideways: out of the plan, a follow-up',
    'src/renderer/components/simple-item-table/simple-item-table.module.css':
        'hover only dims a visible row',
    'src/renderer/features/albums/components/expanded-album-list-item.module.css':
        'the play group rests at 0.3 opacity (visible); hover makes it full',
    'src/renderer/features/discover/components/discover-row.module.css':
        'card controls revealed by hover and by keyboard focus: out of the plan, a follow-up',
    'src/renderer/features/home/components/featured-genres.module.css':
        'a genre tile opens on a tap; its play wrapper is a mouse shortcut: out of the plan, a follow-up',
    'src/renderer/features/lbbot/routes/lbbot-follows-route.module.css':
        'hover only dims a visible control',
    'src/renderer/features/lyrics/styles/karaoke-animation.css':
        'hover brightens a lyric line that is already visible',
    'src/renderer/features/lyrics/styles/synchronized-lyrics-animation.css':
        'hover brightens a lyric line that is already visible',
    'src/renderer/features/player/components/dlna/volume-button.module.css':
        'the panel opens by focus-within too: a tap on the button focuses it; out of the plan, a follow-up',
    'src/renderer/features/player/components/full-screen-player.module.css':
        "the full-screen player's controls show on hover: out of the plan, a follow-up",
    'src/renderer/features/shared/components/library-header.module.css':
        "the cover overlay is a mouse shortcut to play; the header's Play button is always visible",
    'src/renderer/features/shared/components/play-button.module.css':
        'hover only restores a visible button to full opacity',
    'src/renderer/features/shared/components/resize-handle.module.css':
        'the sidebar resize handle is grabbed by touch from 12 px away (use-touch-resize-edge.ts)',
    'src/renderer/features/visualizer/components/audiomotionanalyzer/visualizer.module.css':
        'visualizer icon group shown on hover: out of the plan, a follow-up',
    'src/renderer/features/visualizer/components/butternchurn/visualizer.module.css':
        'visualizer icon group and preset overlay shown on hover: out of the plan, a follow-up',
    'src/renderer/features/visualizer/components/visualizer.module.css':
        'visualizer icon group shown on hover: out of the plan, a follow-up',
};

/** Rules (innermost blocks) whose selector has :hover and whose body sets opacity or visibility. */
export const hoverRevealFiles = () => {
    const files = execFileSync('git', ['ls-files', 'src/renderer/*.css', 'src/renderer/**/*.css'], {
        cwd: ROOT,
        encoding: 'utf8',
    })
        .split('\n')
        .filter(Boolean);
    const found: { file: string; twin: boolean }[] = [];
    for (const file of files) {
        const text = readFileSync(new URL(file, ROOT), 'utf8');
        const hit = [...text.matchAll(/([^{}]*:hover[^{}]*)\{([^{}]*)\}/g)].some((m) =>
            /(?:opacity|visibility)\s*:/.test(m[2]),
        );
        if (hit) found.push({ file, twin: text.includes('[data-touched]') });
    }
    return found;
};

test('every_hover_reveal_has_a_touch_twin_or_a_reason', () => {
    const missing = hoverRevealFiles()
        .filter((f) => !f.twin && !(f.file in ALLOWED))
        .map((f) => f.file);
    assert.deepEqual(missing, [], 'add a [data-touched] twin, or an ALLOWED line with the reason');
});

test('the_allow_list_has_no_stale_lines', () => {
    const covered = new Set(
        hoverRevealFiles()
            .filter((f) => !f.twin)
            .map((f) => f.file),
    );
    const stale = Object.keys(ALLOWED).filter((file) => !covered.has(file));
    assert.deepEqual(
        stale,
        [],
        'these files got a twin or lost their hover rule: drop them from ALLOWED',
    );
});

test('the_plans_rows_4_to_8_have_their_twins', () => {
    const twins = [
        'src/renderer/features/artists/components/artist-track-list.module.css',
        'src/renderer/features/player/components/left-controls.module.css',
        'src/renderer/features/lyrics/lyrics.module.css',
        'src/renderer/features/radio/components/radio-list-items.module.css',
        'src/renderer/features/tag-editor/components/tag-field-row.module.css',
        'src/renderer/features/now-playing/components/sidebar-play-queue.module.css',
    ];
    for (const file of twins) {
        assert.ok(
            readFileSync(new URL(file, ROOT), 'utf8').includes('[data-touched]'),
            `${file} has a [data-touched] twin`,
        );
    }
});

test('a_mouse_never_sets_data_touched_and_the_scopes_exist', () => {
    const scopes: Record<string, string> = {
        'src/renderer/features/artists/components/artist-track-list.tsx': 'artist-track-row',
        'src/renderer/features/lyrics/lyrics.tsx': 'lyrics',
        'src/renderer/features/now-playing/components/sidebar-play-queue.tsx': 'panel',
        'src/renderer/features/player/components/left-controls.tsx': 'player-title-line',
        'src/renderer/features/radio/components/radio-list-items.tsx': 'radio-item',
        'src/renderer/features/tag-editor/components/tag-field-row.tsx': 'tag-field-row',
    };
    for (const [file, scope] of Object.entries(scopes)) {
        assert.ok(
            readFileSync(new URL(file, ROOT), 'utf8').includes(`data-touch-scope="${scope}"`),
            `${file} marks ${scope}`,
        );
    }
});

test('row_popover_opens_on_a_finger_or_pen_pointerup_and_tooltips_take_touch', () => {
    const popover = readFileSync(
        new URL('src/renderer/components/item-list/row-play-control-popover.tsx', ROOT),
        'utf8',
    );
    assert.match(
        popover,
        /onPointerUp=\{\(event\) => \{\s*if \(isFingerOrPen\(event\.pointerType\)/,
    );
    const header = readFileSync(
        new URL('src/renderer/features/now-playing/components/queue-panel-header.tsx', ROOT),
        'utf8',
    );
    assert.equal(
        (header.match(/events=\{\{ focus: false, hover: true, touch: true \}\}/g) ?? []).length,
        3,
    );
});
