import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { createRunStore, waitForKey } from './get-artist-runs.ts';

/**
 * Discovery stage 2 fix round, finding 2: a "Get this artist" run outlives its box. Closing the
 * box mid-run does not end the run or lose its sentence, a reopen shows the running run, and a
 * second run cannot start while one is running.
 *
 *     node --test src/renderer/features/lbbot/get-artist-runs.harness.ts
 */

test('one_run_at_a_time', () => {
    const runs = createRunStore();
    assert.equal(runs.start('a', 3), true);
    assert.equal(runs.start('a', 3), false);
    assert.equal(runs.start('b', 2), false, 'not even for another artist');
    runs.finish('a', 'Added 3 albums.', 3);
    assert.equal(runs.start('b', 2), true);
});

test('a_reopen_sees_the_running_run', () => {
    const runs = createRunStore();
    runs.start('a', 4);
    runs.progress('a', 1, 4);
    assert.deepEqual(runs.get('a'), { added: 0, done: 1, result: null, total: 4 });
    runs.finish('a', 'Added 4 albums.', 4);
    // How many were added, beside the sentence: above 0 the box offers the wishlist.
    assert.deepEqual(runs.get('a'), { added: 4, done: 4, result: 'Added 4 albums.', total: 4 });
    assert.equal(runs.get('b'), null);
});

test('closing_clears_only_a_finished_run', () => {
    const runs = createRunStore();
    runs.start('a', 2);
    runs.clearIfDone('a');
    assert.notEqual(runs.get('a'), null, 'a running run survives a close');
    runs.finish('a', 'Added 2 albums.', 2);
    runs.clearIfDone('a');
    assert.equal(runs.get('a'), null);
});

test('subscribers_hear_every_change', () => {
    const runs = createRunStore();
    let heard = 0;
    const stop = runs.subscribe(() => (heard += 1));
    runs.start('a', 1);
    runs.progress('a', 1, 1);
    runs.finish('a', 'Added 1 album.', 1);
    stop();
    runs.clearIfDone('a');
    assert.equal(heard, 3);
});

// B-502 (focus back to the opener) is `pageBoxes.close`'s now: page-boxes.harness.ts.

// B-501: the disabled Add says whose run it waits for.
test('the_store_names_the_artist_whose_run_is_going', () => {
    const runs = createRunStore();
    assert.equal(runs.busyLabel(), null);
    runs.start('a', 3, 'Linkin Park');
    assert.equal(runs.busyLabel(), 'Linkin Park');
    runs.finish('a', 'Added 3 albums.', 3);
    assert.equal(runs.busyLabel(), null);
    runs.start('b', 2);
    assert.equal(runs.busyLabel(), '');
});

test('the_waiting_words_exist', () => {
    const en = JSON.parse(
        readFileSync(new URL('../../../i18n/locales/en.json', import.meta.url), 'utf8'),
    );
    assert.equal(en.naviConnect.getArtist.waitFor, "Adding {{artist}}'s albums first.");
});

test('a_run_with_no_artist_name_reads_without_one', () => {
    // B-501: never "Adding 's albums first."
    assert.equal(waitForKey('Radiohead'), 'naviConnect.getArtist.waitFor');
    assert.equal(waitForKey(''), 'naviConnect.getArtist.waitForUnnamed');
    assert.equal(waitForKey(null), 'naviConnect.getArtist.waitForUnnamed');
    const en = JSON.parse(
        readFileSync(new URL('../../../i18n/locales/en.json', import.meta.url), 'utf8'),
    );
    assert.equal(en.naviConnect.getArtist.waitForUnnamed, "Adding another artist's albums first.");
});
