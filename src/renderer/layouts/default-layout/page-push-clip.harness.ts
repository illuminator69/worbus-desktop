import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * B-594: a page's push and pop move the animated page 18 px sideways inside the content column
 * (`.main-content-body-scroll`, which scrolls). A transformed child widens the scroller's scrollable
 * area, so for the 220 ms of the move a horizontal scrollbar can show and push the page up (the
 * 8 px tab rise did the same, vertically, until S-153 clipped the Browse and Library frames). The
 * page itself clips its own contents (`overflow: hidden`, 100% wide), so the column never needs a
 * sideways scroll of its own: its x overflow is clipped.
 *
 *     node --test src/renderer/layouts/default-layout/page-push-clip.harness.ts
 */

const rule = (css: string, selector: string) => {
    const at = css.indexOf(`${selector} {`);
    assert.ok(at >= 0, `${selector} exists`);
    return css.slice(at, css.indexOf('}', at));
};

const read = (name: string) => readFileSync(new URL(name, import.meta.url), 'utf8');

test('the_content_column_clips_the_pages_sideways_move', () => {
    const column = rule(read('./main-content.module.css'), '.main-content-body-scroll');
    assert.match(column, /overflow-x:\s*(hidden|clip)\s*;/);
    // It still scrolls up and down.
    assert.match(column, /overflow(-y)?:\s*auto\s*;/);
});

test('the_move_is_the_one_the_clip_is_for', () => {
    const page = read('../../features/shared/components/animated-page.module.css');
    assert.match(page, /translateX\(18px\)/);
    assert.match(page, /translateX\(-18px\)/);
});
