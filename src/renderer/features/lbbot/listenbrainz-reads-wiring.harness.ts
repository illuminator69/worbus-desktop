import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * Discovery stage 2 fix round: wiring that is not pure, pinned by reading the source (as
 * `fresh-title.harness.ts` does).
 *
 *     node --test src/renderer/features/lbbot/listenbrainz-reads-wiring.harness.ts
 */

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

const hook = (src: string, name: string) => {
    const match = new RegExp(`export const ${name} = [\\s\\S]*?\\n};`).exec(src);
    assert.ok(match, name);
    return match[0];
};

test('a_quiet_failure_is_not_kept_fresh', () => {
    // Review note 5: a fail-soft null (502, timeout, lb-bot down) is asked again on the next
    // mount, not kept for an hour.
    const src = read('./hooks/use-lbbot.ts');
    for (const name of [
        'useLbBotArtistPopularity',
        'useLbBotListenBrainzChart',
        'useLbBotPlaylistsMissing',
    ]) {
        assert.ok(hook(src, name).includes('staleUnlessAnswered('), name);
    }
});

test('the_three_reads_are_asked_again_on_a_new_hub_connection', () => {
    const src = read('./hooks/use-lbbot.ts');
    const kinds = /const LB_OWNERSHIP_KINDS = new Set\(\[([\s\S]*?)\]\);/.exec(src);
    assert.ok(kinds);
    for (const kind of ['artist-popularity', 'lb-chart', 'playlists-missing']) {
        assert.ok(kinds[1].includes(`'${kind}'`), kind);
    }
});

test('the_popular_label_takes_no_row_of_its_own', () => {
    // Ruling 11: inside the tile's existing box, laid over the cover, so a late answer moves nothing.
    const css = read('../discography/components/discography.module.css');
    const rule = /\.lb-popular-frame \{([\s\S]*?)\}/.exec(css);
    assert.ok(rule, '.lb-popular-frame');
    assert.match(rule[1], /position: absolute;/);
    assert.match(rule[1], /aspect-ratio: 1;/);
});

test('the_dialog_announces_its_sentence_and_isolates_the_name', () => {
    const src = read('./components/get-artist-modal.tsx');
    assert.match(src, /aria-live="polite"/);
    assert.match(src, /role="status"/);
    assert.match(src, /name: iso\(artistName\)/);
    const rows = read('../discover/components/listenbrainz-reads-rows.tsx');
    assert.match(rows, /playlists\.map\(iso\)/);
});
