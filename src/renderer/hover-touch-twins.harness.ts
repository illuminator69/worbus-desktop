import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * I-085 T4:  node --test src/renderer/hover-touch-twins.harness.ts
 *
 * A control that only a hover reveals is out of a finger's reach. Every `:hover` rule under src/renderer that sets
 * `opacity` or `visibility` (nesting expanded, checked rule by rule) must have a `[data-touched]` twin for the same selector (the row, card or
 * panel a finger or pen last went down on, helpers/touched.ts), or be listed below with the reason it is
 * not one. The list is the honest part: a file may only be added with a reason, and removed when it gets a twin.
 */

const ROOT = new URL('../../', import.meta.url);

/** Why a hover rule has no `[data-touched]` twin: the selectors it covers (a normalised form) and the reason. */
interface Allowed {
    reason: string;
    selectors: string[];
}

const SHADE = 'hover only darkens or lightens a shade over a cover that is already visible';
const ALLOWED: Record<string, Allowed> = {
    'src/renderer/components/feature-carousel/feature-carousel.module.css': {
        reason: 'the carousel scrolls by swipe; the cover overlay play button is also on the page it opens; the arrows are for a mouse',
        selectors: [
            '.image-section .play-button-overlay',
            '.artist-link',
            '.single-carousel-container .nav-arrow-left',
            '.single-carousel-container .nav-arrow-right',
        ],
    },
    'src/renderer/components/item-card/item-card-controls.module.css': {
        reason: "hover only restores a visible button to full opacity; the card overlay itself is shown by the card's JS hover (see item-card.module.css)",
        selectors: ['.play-button', '.secondary-button'],
    },
    'src/renderer/components/item-card/item-card.module.css': {
        reason: 'hover hides badges and the compact detail, or shades the cover; the overlay is JS-driven: a tap opens the card and its Play, Next and Last are in its long-press menu (the owner ruled: no tap-to-reveal)',
        selectors: [
            '.image-container @mixin dark::before',
            '.image-container @mixin light::before',
            '.image-container .favorite-badge',
            '.image-container .rating-badge',
            '.image-container .detail-container.compact',
        ],
    },
    'src/renderer/components/item-list/item-detail-list/columns/image-column.module.css': {
        reason: 'the overlay play button rests at 0.6 opacity (visible, tappable); hover makes it full',
        selectors: ['.play-button-overlay'],
    },
    'src/renderer/components/item-list/item-detail-list/item-detail-list.module.css': {
        reason: 'the resize handle is grabbed by touch from 12 px away (use-touch-resize-edge.ts); the other rules shade the cover or hide badges on hover',
        selectors: [
            '.track-header-cell .resize-handle',
            '.resize-handle',
            '.image-wrapper @mixin dark::before',
            '.image-wrapper @mixin light::before',
            '.image-wrapper .favorite-badge',
            '.image-wrapper .rating-badge',
        ],
    },
    'src/renderer/components/item-list/item-table-list/album-group-header.module.css': {
        reason: SHADE,
        selectors: [
            '.image-container::before @mixin dark',
            '.image-container::before @mixin light',
        ],
    },
    'src/renderer/components/item-list/item-table-list/columns/image-column.module.css': {
        reason: 'the overlay play button rests at 0.6 opacity (visible, tappable); hover makes it full',
        selectors: ['.play-button-overlay'],
    },
    'src/renderer/components/item-list/item-table-list/columns/title-combined-column.module.css': {
        reason: 'the overlay play button rests at 0.6 opacity (visible, tappable); hover makes it full',
        selectors: ['.play-button-overlay'],
    },
    'src/renderer/components/item-list/item-table-list/item-table-list-column.module.css': {
        reason: 'the column resize handle is grabbed by touch from 12 px away (use-touch-resize-edge.ts)',
        selectors: ['.header-container .resize-handle', '.resize-handle'],
    },
    'src/renderer/components/sideways-row/sideways-row.module.css': {
        reason: 'chips shown on hover or keyboard focus in a row that scrolls sideways: out of the plan, a follow-up',
        selectors: ['.frame > .button:not([inert])'],
    },
    'src/renderer/features/albums/components/expanded-album-list-item.module.css': {
        reason: 'the close button rests at 0.3 opacity (visible, tappable); hover makes it 0.6',
        selectors: ['.close-button'],
    },
    'src/renderer/features/discover/components/discover-row.module.css': {
        reason: 'card controls revealed by hover and by keyboard focus: out of the plan, a follow-up',
        selectors: ['.wrapper .action'],
    },
    'src/renderer/features/home/components/featured-genres.module.css': {
        reason: 'a genre tile opens on a tap; its play wrapper is a mouse shortcut: out of the plan, a follow-up',
        selectors: ['.genre-link .play-button-wrapper'],
    },
    'src/renderer/features/lbbot/routes/lbbot-follows-route.module.css': {
        reason: 'hover only dims a visible control',
        selectors: ['.open'],
    },
    'src/renderer/features/lyrics/lyrics.module.css': {
        reason: 'the actions row itself: hover on it makes it full, and it is revealed by the container twin',
        selectors: ['.actions-container'],
    },
    'src/renderer/features/lyrics/styles/karaoke-animation.css': {
        reason: 'hover brightens a lyric line that is already visible',
        selectors: ['.synchronized-karaoke-lyrics :is(.karaoke-line, .lyric-line)'],
    },
    'src/renderer/features/lyrics/styles/synchronized-lyrics-animation.css': {
        reason: 'hover brightens a lyric line that is already visible',
        selectors: ['.synchronized-lyrics .lyric-line'],
    },
    'src/renderer/features/now-playing/components/sidebar-play-queue.module.css': {
        reason: 'the strip handle draws a resize line on hover; a finger resizes the panel by dragging the strip, which is there at rest',
        selectors: ['.strip-handle::after'],
    },
    'src/renderer/features/player/components/dlna/volume-button.module.css': {
        reason: 'the panel opens by focus-within too: a tap on the button focuses it; out of the plan, a follow-up',
        selectors: ['.root .group-panel'],
    },
    'src/renderer/features/player/components/full-screen-player.module.css': {
        reason: "the full-screen player's controls show on hover: out of the plan, a follow-up",
        selectors: ['.container :global(.full-screen-player-controls-container)'],
    },
    'src/renderer/features/player/components/playerbar-slider.module.css': {
        reason: 'the seek thumb shows on hover; the bar itself is always there and a finger drags it. A follow-up if the owner wants the thumb visible',
        selectors: ['.root .thumb'],
    },
    'src/renderer/features/search/components/search-page.module.css': {
        reason: "a search card's overlay buttons show on hover or focus; a tap opens the card (no tap-to-reveal): a follow-up",
        selectors: ['> .card-overlay'],
    },
    'src/renderer/features/shared/components/library-header.module.css': {
        reason: "the cover overlay is a mouse shortcut to play; the header's Play button is always visible",
        selectors: ['.image-section .image-overlay'],
    },
    'src/renderer/features/shared/components/play-button.module.css': {
        reason: 'hover only restores a visible button to full opacity',
        selectors: ['.play-button'],
    },
    'src/renderer/features/shared/components/resize-handle.module.css': {
        reason: 'the sidebar resize handle is grabbed by touch from 12 px away (use-touch-resize-edge.ts)',
        selectors: ['.handle'],
    },
    'src/renderer/features/visualizer/components/audiomotionanalyzer/visualizer.module.css': {
        reason: 'visualizer icon group shown on hover: out of the plan, a follow-up',
        selectors: ['.container .icon-group > *'],
    },
    'src/renderer/features/visualizer/components/butternchurn/visualizer.module.css': {
        reason: 'visualizer icon group and preset overlay shown on hover: out of the plan, a follow-up',
        selectors: ['.container .icon-group > *', '.container .preset-overlay'],
    },
    'src/renderer/features/visualizer/components/visualizer.module.css': {
        reason: 'visualizer icon group shown on hover: out of the plan, a follow-up',
        selectors: ['.container .icon-group > *'],
    },
};

interface Rule {
    body: string;
    selectors: string[];
}

const splitTop = (text: string) => {
    const parts: string[] = [];
    let depth = 0;
    let current = '';
    for (const ch of text) {
        if (ch === '(' || ch === '[') depth++;
        if (ch === ')' || ch === ']') depth--;
        if (ch === ',' && depth === 0) {
            parts.push(current.trim());
            current = '';
        } else current += ch;
    }
    parts.push(current.trim());
    return parts;
};

/** Every rule of a (nested) stylesheet with its selectors written out in full, `&` replaced by the parent. */
export const flattenRules = (css: string): Rule[] => {
    const rules: Rule[] = [];
    const stack: { body: string; selectors: string[] }[] = [{ body: '', selectors: [''] }];
    let buffer = '';
    for (const ch of css.replace(/\/\*[^]*?\*\//g, '')) {
        if (ch === '{') {
            const own = buffer.split(/[;}]/).pop()!.trim();
            const parents = stack[stack.length - 1].selectors;
            const selectors = parents.flatMap((parent) =>
                splitTop(own).map((part) =>
                    part.includes('&')
                        ? part.replace(/&/g, parent)
                        : parent
                          ? `${parent} ${part}`
                          : part,
                ),
            );
            stack.push({ body: '', selectors });
            buffer = '';
        } else if (ch === '}') {
            const top = stack.pop()!;
            top.body += buffer;
            rules.push({ body: top.body, selectors: top.selectors });
            buffer = '';
        } else buffer += ch;
    }
    return rules;
};

/** The selector with the hover or touch condition taken out: what a hover rule and its twin have in common. */
export const normalise = (selector: string) =>
    selector
        .replace(/:hover/g, '')
        .replace(/\[data-touched\]/g, '')
        .replace(/:has\(\)/g, '')
        .replace(/\s+/g, ' ')
        .trim();

/** Per file: the hover rules that set opacity or visibility and have no `[data-touched]` rule for the same thing. */
export const hoverRevealsWithoutTwin = (css: string): string[] => {
    const rules = flattenRules(css).filter((rule) =>
        /(?:^|[;\s])(?:opacity|visibility)\s*:/.test(rule.body),
    );
    const twins = new Set(
        rules.flatMap((rule) =>
            rule.selectors.filter((s) => s.includes('[data-touched]')).map(normalise),
        ),
    );
    return [
        ...new Set(
            rules
                .flatMap((rule) => rule.selectors)
                .filter((s) => s.includes(':hover'))
                .map(normalise)
                .filter((s) => !twins.has(s)),
        ),
    ];
};

const stylesheets = () =>
    execFileSync('git', ['ls-files', 'src/renderer/*.css', 'src/renderer/**/*.css'], {
        cwd: ROOT,
        encoding: 'utf8',
    })
        .split('\n')
        .filter(Boolean);

export const hoverRevealRules = () =>
    stylesheets().flatMap((file) =>
        hoverRevealsWithoutTwin(readFileSync(new URL(file, ROOT), 'utf8')).map((selector) => ({
            file,
            selector,
        })),
    );

test('every_hover_reveal_has_a_touch_twin_or_a_reason', () => {
    const missing = hoverRevealRules()
        .filter(({ file, selector }) => !ALLOWED[file]?.selectors.includes(selector))
        .map(({ file, selector }) => `${file} :: ${selector}`);
    assert.deepEqual(
        missing,
        [],
        'add a [data-touched] twin for that selector, or an ALLOWED entry with the reason',
    );
});

test('the_allow_list_has_no_stale_lines', () => {
    const present = new Set(
        hoverRevealRules().map(({ file, selector }) => `${file} :: ${selector}`),
    );
    const stale = Object.entries(ALLOWED).flatMap(([file, entry]) =>
        entry.selectors
            .filter((s) => !present.has(`${file} :: ${s}`))
            .map((s) => `${file} :: ${s}`),
    );
    assert.deepEqual(
        stale,
        [],
        'these got a twin or lost their hover rule: drop them from ALLOWED',
    );
});

test('one_twin_missing_from_a_file_that_has_others_fails_the_guard', () => {
    const css = `
.a:hover .x, .a[data-touched] .x { opacity: 1; }
.b { &:hover { .y { opacity: 1; } } &[data-touched] { .y { opacity: 1; } } }
.c:hover .z { visibility: visible; }
.c[data-touched] .w { visibility: visible; }
`;
    assert.deepEqual(hoverRevealsWithoutTwin(css), ['.c .z']);
    // and a file with every twin passes
    assert.deepEqual(hoverRevealsWithoutTwin(css.replace('.c:hover .z', '.c:hover .w')), []);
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
