import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
    coverageText,
    folderName,
    initialGapSelection,
    initialSelection,
    isSafeSource,
    listingNeedsAsking,
    oneTapReview,
    pickedIn,
    refusalSaysListIsStale,
    refusalUnder,
    shownSelection,
    sourceAction,
    sourceKey,
    sourceRank,
} from './source-cards-model.ts';

/**
 * R11 (B-222): which source card a box selects on the user's behalf, and what a card says. Ported
 * from Worbus for Android's `preselectedSource` rule (RequestStageTest / GapStageTest's sources case).
 *
 *     node --test src/renderer/features/lbbot/components/source-cards-model.harness.ts
 */

const source = (over: Record<string, unknown> = {}) => ({
    albumMatchOk: true,
    artistVerified: true as boolean | undefined,
    coverage: '',
    coverageDetail: { haveTracks: 12, totalTracks: 12, unmatched: [] as string[] },
    coverageFull: true,
    folder: 'Music\\Artist\\Album (2001)',
    id: 0,
    peer: 'p',
    rank: 1,
    recommended: true,
    ...over,
});

test('safeTopIsPreselected', () => {
    assert.equal(initialSelection([source({ id: 0 }), source({ id: 1, recommended: false })]), 0);
    // The safe one wherever it sits in the list.
    assert.equal(initialSelection([source({ id: 0, recommended: false }), source({ id: 1 })]), 1);
    // A missing artistVerified is the server's own True.
    assert.equal(initialSelection([source({ artistVerified: undefined, id: 3 })]), 3);
});

test('unsafeTopIsNot', () => {
    assert.equal(initialSelection([source({ artistVerified: false })]), null);
    assert.equal(initialSelection([source({ albumMatchOk: false })]), null);
    assert.equal(initialSelection([source({ coverageFull: false })]), null);
    assert.equal(initialSelection([source({ recommended: false })]), null);
    // No fallback to "the first verified row": a default is not consent.
    assert.equal(
        initialSelection([source({ recommended: false }), source({ id: 1, recommended: false })]),
        null,
    );
});

test('emptyIsNull', () => {
    assert.equal(initialSelection([]), null);
});

test('a pick wins while it is still listed, and falls back when it is gone', () => {
    const rows = [source({ id: 0 }), source({ id: 1, recommended: false })];
    assert.equal(shownSelection(rows, 1), 1);
    assert.equal(shownSelection(rows, 7), 0);
    assert.equal(shownSelection(rows, null), 0);
    assert.equal(shownSelection([source({ albumMatchOk: false })], null), null);
});

test('isSafeSource needs all four', () => {
    assert.equal(isSafeSource(source()), true);
    assert.equal(isSafeSource(source({ artistVerified: false })), false);
});

test('the coverage line counts tracks against the release', () => {
    // Review minor 9: the words are en.json's; the model says which line and with what counts.
    assert.deepEqual(coverageText(source()), { kind: 'all', total: 12 });
    assert.deepEqual(
        coverageText(source({ coverageDetail: { haveTracks: 9, totalTracks: 12, unmatched: [] } })),
        { have: 9, kind: 'some', total: 12 },
    );
    assert.deepEqual(
        coverageText(
            source({
                coverage: 'partial',
                coverageDetail: { haveTracks: 0, totalTracks: 0, unmatched: [] },
            }),
        ),
        { kind: 'word', word: 'partial' },
    );
    assert.deepEqual(
        coverageText(
            source({
                coverage: '',
                coverageDetail: { haveTracks: 0, totalTracks: 0, unmatched: [] },
            }),
        ),
        { kind: 'unknown' },
    );
});

test('rank and folder name', () => {
    assert.equal(sourceRank({ id: 4, rank: 0 }), 5);
    assert.equal(sourceRank({ id: 4, rank: 2 }), 2);
    assert.equal(folderName(source()), 'Album (2001)');
    assert.equal(folderName(source({ folder: 'a/b/c/' })), 'c');
    assert.equal(folderName(source({ folder: '' })), 'p');
});

test("a gap preselects by Worbus for Android's three terms: its sources carry no coverage", () => {
    // Review minor 4: lb-bot's gap sources have no coverageFull, so the album's rule never fired.
    assert.equal(initialGapSelection([source({ coverageFull: false, id: 2 })]), 2);
    assert.equal(initialGapSelection([source({ artistVerified: undefined, id: 3 })]), 3);
    assert.equal(initialGapSelection([source({ artistVerified: false })]), null);
    assert.equal(initialGapSelection([source({ albumMatchOk: false })]), null);
    assert.equal(initialGapSelection([source({ recommended: false })]), null);
    // A pick still wins over it, and the gap's preselection is what a box falls back to.
    const rows = [source({ coverageFull: false, id: 0 }), source({ id: 1, recommended: false })];
    assert.equal(shownSelection(rows, 1, initialGapSelection(rows)), 1);
    assert.equal(shownSelection(rows, null, initialGapSelection(rows)), 0);
    assert.equal(shownSelection(rows, null), null);
});

test('a listing is kept by the folder it lists, not by its place in one search', () => {
    // Review minor 11: after Search again, index 0 can be another folder; its old listing must
    // not show under it, and the same folder at a new index keeps what was fetched for it.
    const first = source({ folder: 'A', id: 0, peer: 'p' });
    const again = source({ folder: 'B', id: 0, peer: 'p' });
    const moved = source({ folder: 'A', id: 3, peer: 'p' });
    assert.notEqual(sourceKey(first), sourceKey(again));
    assert.equal(sourceKey(first), sourceKey(moved));
    assert.notEqual(sourceKey(first), sourceKey(source({ folder: 'A', id: 0, peer: 'q' })));
});

test('a pick follows its folder through a new search, never its place in the list', () => {
    const a = source({ folder: 'A', id: 0, peer: 'p', recommended: false });
    const b = source({ folder: 'B', id: 1, peer: 'q', recommended: false });
    // Search again: C came in at B's old place, and B moved down.
    const c = source({ folder: 'C', id: 1, otherVersions: true, peer: 'r', recommended: false });
    const moved = { ...b, id: 2 };
    assert.equal(pickedIn([a, b], b), 1);
    assert.equal(pickedIn([a, c, moved], b), 2);
    // B is gone: nothing is picked, least of all C, and the box falls back to the safe one or none.
    assert.equal(pickedIn([a, c], b), null);
    assert.equal(shownSelection([a, c], pickedIn([a, c], b)), null);
    const safe = source({ folder: 'S', id: 0, peer: 's' });
    assert.equal(shownSelection([safe, c], pickedIn([safe, c], b)), 0);
    assert.equal(pickedIn([a, b], null), null);
});

test('the album page picks by folder, not by the place the pick had (M2)', () => {
    // The hook cannot run here; without this a flagged folder could sit selected after Search again,
    // one press from downloading, and every case above would still pass.
    const hook = readFileSync(new URL('../hooks/use-album-request.ts', import.meta.url), 'utf8');
    assert.match(hook, /const selectedId = shownSelection\(rows, pickedIn\(rows, chosen\)\);/);
    assert.doesNotMatch(hook, /chosen\??\.id/);
});

test('a refusal says the list is stale by its code, else by its status, never by its words', () => {
    // lb-bot's /api/gaps/<id>/fetch: the card's index is out of the kept list, or there is none.
    assert.equal(refusalSaysListIsStale({ code: 'bad_source', status: 400 }), true);
    assert.equal(refusalSaysListIsStale({ code: 'no_sources', status: 400 }), true);
    // Phase A (B-360): lb-bot addresses a source by its folder's id and refuses one today's list
    // does not hold with 409 `stale_source`: a newer search replaced the card's list.
    assert.equal(refusalSaysListIsStale({ code: 'stale_source', status: 409 }), true);
    // Other reasons with a code: Search again would not help.
    assert.equal(refusalSaysListIsStale({ code: 'nothing_to_fetch', status: 400 }), false);
    assert.equal(refusalSaysListIsStale({ code: 'not_found', status: 410 }), false);
    // No code: only 410 Gone says it; a 200 carrying ok false, or a plain 400, does not.
    assert.equal(refusalSaysListIsStale({ status: 410 }), true);
    assert.equal(refusalSaysListIsStale({ status: 200 }), false);
    assert.equal(refusalSaysListIsStale({ status: 400 }), false);
});

test('a refusal stays with the folder it was asked for, not with its place in the list', () => {
    // Review F3: a search started elsewhere replaces the cards while the box stays on its sources,
    // and index 0 is now another folder. lb-bot's "no longer in the list" must not show under it.
    const refused = {
        message: 'Source index out of range',
        sourceKey: sourceKey(source({ folder: 'A', id: 0, peer: 'p' })),
        stale: true,
    };
    assert.equal(refusalUnder(refused, source({ folder: 'B', id: 0, peer: 'q' })), null);
    assert.equal(refusalUnder(refused, source({ folder: 'A', id: 3, peer: 'p' })), refused);
    assert.equal(refusalUnder(null, source({ folder: 'A', id: 0, peer: 'p' })), null);
});

test('a folder refused as stale is asked again once a newer list holds it', () => {
    // Phase A (B-360): a card read from list A, opened after a search replaced it, is answered 409
    // stale_source. Its folder can come back in list B under the same id (ids are folder
    // identities), and opening it there must ask lb-bot again, not show A's refusal forever.
    const refused = { listAt: 100, result: { ok: false } };
    assert.equal(listingNeedsAsking(undefined, 100), true, 'never asked');
    assert.equal(listingNeedsAsking(refused, 100), false, 'the same list: its answer stands');
    assert.equal(listingNeedsAsking(refused, 200), true, 'a newer list: ask again');
    const listed = { listAt: 100, result: { ok: true } };
    assert.equal(listingNeedsAsking(listed, 200), false, 'a listing is the folder, kept');
});

// ---- B-650 / S-161: a folder named as other versions (contract C-7, C-8; review F9) ------------

const flagged = (over: Record<string, unknown> = {}) =>
    source({
        coverageFull: false,
        flags: ["files named as other versions of the album's tracks"],
        otherVersions: true,
        recommended: false,
        ...over,
    });

test('a flagged row is never chosen for the user, even if it were marked recommended', () => {
    assert.equal(isSafeSource(flagged({ coverageFull: true, recommended: true })), false);
    assert.equal(
        initialSelection([flagged({ coverageFull: true, id: 0, recommended: true })]),
        null,
    );
    assert.equal(initialSelection([flagged({ id: 0 }), source({ id: 1 })]), 1);
});

test('one tap: a flagged first row is never taken, known by otherVersions', () => {
    assert.equal(oneTapReview(flagged(), ''), 'otherVersions');
    // even if lb-bot had left coverageFull true on it
    assert.equal(
        oneTapReview(flagged({ coverageFull: true, recommended: true }), ''),
        'otherVersions',
    );
    // never by its label: the label alone, without otherVersions, is an ordinary flag
    assert.equal(
        oneTapReview(
            source({ flags: ["files named as other versions of the album's tracks"] }),
            '',
        ),
        null,
    );
});

test('one tap: a first row lb-bot did not ask (coverageFull false on a full count) is not taken', () => {
    const notAsked = source({ coverageFull: false, otherVersions: false, recommended: false });
    assert.equal(oneTapReview(notAsked, ''), 'incomplete');
});

test('one tap: the clean complete first row is taken; the other reasons are as before', () => {
    assert.equal(oneTapReview(source({ format: 'FLAC', otherVersions: false }), 'flac-any'), null);
    assert.equal(oneTapReview(source({ albumMatchOk: false }), ''), 'uncertainMatch');
    assert.equal(oneTapReview(source({ artistVerified: false }), ''), 'unverifiedArtist');
    assert.equal(oneTapReview(source({ format: 'MP3' }), 'flac-any'), 'wrongFormat');
    assert.equal(
        oneTapReview(
            source({ coverageDetail: { haveTracks: 0, totalTracks: 0, unmatched: [] } }),
            '',
        ),
        'incomplete',
    );
});

test("C-8: a flagged row's action is Download it anyway…, every other row's the ordinary one", () => {
    assert.equal(sourceAction(flagged()), 'downloadAnyway');
    assert.equal(sourceAction(source({ otherVersions: false })), 'download');
    assert.equal(sourceAction(source()), 'download');
});
