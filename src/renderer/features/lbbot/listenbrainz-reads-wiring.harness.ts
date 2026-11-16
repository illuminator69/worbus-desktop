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

test('the_popular_word_fills_the_cards_existing_bottom_line', () => {
    // Rulings 11 and 13: plain text in the card's last text line (under the title and year), so a
    // late answer adds no line, and never on the cover, where the owned card's expand control is.
    const css = read('../discography/components/discography.module.css');
    assert.doesNotMatch(css, /\.lb-popular/);
    const tile = read('../discography/components/release-tile.tsx');
    assert.doesNotMatch(tile, /lbPopularFrame|styles\.lbPopular/);
    assert.doesNotMatch(
        tile,
        /ReleasePill tone="active">\s*\{t\('naviConnect\.discography\.pill\.lbPopular'\)/,
    );
    assert.match(tile, /rows=\{tileRows\}/);
    assert.match(tile, /popular=\{item\.lbPopular\}/);
    const missing = read('./components/missing-album-tile.tsx');
    assert.match(missing, /popularLine\(year, /);
});

test('the_dialog_announces_its_sentence_and_isolates_the_name', () => {
    const src = read('./components/get-artist-modal.tsx');
    assert.match(src, /aria-live="polite"/);
    assert.match(src, /role="status"/);
    assert.match(src, /name: iso\(artistName\)/);
    const rows = read('../discover/components/listenbrainz-reads-rows.tsx');
    assert.match(rows, /playlists\.map\(iso\)/);
});
