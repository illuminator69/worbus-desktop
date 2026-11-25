import assert from 'node:assert/strict';
import test from 'node:test';

import { followsBody, followsSetBody } from './follows-body.ts';

/**
 * Discovery stage 3, follow an artist (I-007), Task D1:
 *   node --test src/main/features/core/lbbot/follows-body.harness.ts
 *
 * `GET /lb/follows`'s answer (and each write's, which is the same body plus `ok`) as main hands it
 * to the renderer. Allowlisted and read with defaults: an unknown release state reads `out`, a
 * follow without a MusicBrainz id is dropped, `types` keeps the three this app knows, an absent
 * `autoMeans` reads `add` and an absent `autoAddOn` reads on.
 */

const MBID = 'a74b1b7f-71a5-4011-9441-d0b5e4122711';
const MBID_2 = '8bfac288-ccc5-448d-9573-c33ea2aa5c30';

const BODY = {
    autoAddOn: false,
    autoMeans: 'ask',
    checkedAt: 1_764_000_000,
    followed: MBID,
    follows: [
        {
            artistId: 'nd-1',
            auto: true,
            followedAt: 1_763_000_000,
            last: {
                releaseDate: '2026-11-20',
                rgid: 'rg-1',
                state: 'added',
                title: 'New One',
                type: 'Album',
            },
            mbid: MBID,
            name: 'Radiohead',
            types: ['Album', 'EP'],
        },
        {
            artistId: '',
            auto: false,
            followedAt: 1_762_000_000,
            last: null,
            mbid: MBID_2,
            name: 'Red Hot Chili Peppers',
            types: ['Single'],
        },
    ],
    intervalSeconds: 86400,
    lastError: '',
    lastErrorAt: null,
    max: 500,
    ok: true,
    releases: [
        {
            artist: 'Radiohead',
            artistMbid: MBID,
            coverUrl: 'https://coverartarchive.org/release-group/rg-1/front-250',
            note: '',
            releaseDate: '2026-11-20',
            rgid: 'rg-1',
            state: 'added',
            title: 'New One',
            type: 'Album',
        },
    ],
};

test('a_whole_answer_reads_field_for_field', () => {
    const body = followsBody(BODY);
    assert.ok(body);
    assert.deepEqual(body, {
        autoAddOn: false,
        autoMeans: 'ask',
        checkedAt: 1_764_000_000,
        follows: [
            {
                artistId: 'nd-1',
                auto: true,
                followedAt: 1_763_000_000,
                last: {
                    releaseDate: '2026-11-20',
                    rgid: 'rg-1',
                    state: 'added',
                    title: 'New One',
                    type: 'Album',
                },
                mbid: MBID,
                name: 'Radiohead',
                types: ['Album', 'EP'],
            },
            {
                artistId: '',
                auto: false,
                followedAt: 1_762_000_000,
                last: null,
                mbid: MBID_2,
                name: 'Red Hot Chili Peppers',
                types: ['Single'],
            },
        ],
        intervalSeconds: 86400,
        lastError: '',
        lastErrorAt: null,
        max: 500,
        releases: [
            {
                artist: 'Radiohead',
                artistMbid: MBID,
                coverUrl: 'https://coverartarchive.org/release-group/rg-1/front-250',
                note: '',
                releaseDate: '2026-11-20',
                rgid: 'rg-1',
                state: 'added',
                title: 'New One',
                type: 'Album',
            },
        ],
    });
});

test('an_unknown_release_state_reads_out', () => {
    const body = followsBody({
        follows: [
            {
                last: { releaseDate: '2026-12-01', rgid: 'rg-9', state: 'later', title: 'X' },
                mbid: MBID,
                name: 'A',
            },
        ],
        releases: [{ artistMbid: MBID, rgid: 'rg-9', state: 'something-new', title: 'X' }],
    });
    assert.equal(body?.releases[0].state, 'out');
    assert.equal(body?.follows[0].last?.state, 'out');
    // Every known state survives.
    for (const state of ['upcoming', 'out', 'waiting', 'added', 'removed', 'owned']) {
        assert.equal(followsBody({ releases: [{ rgid: 'r', state }] })?.releases[0].state, state);
    }
});

test('a_follow_without_a_valid_mbid_is_dropped_and_a_release_without_rgid_too', () => {
    const body = followsBody({
        follows: [
            { mbid: 'not-a-uuid', name: 'Nobody' },
            { name: 'No id at all' },
            { mbid: MBID.toUpperCase(), name: 'Shouting' },
        ],
        releases: [{ title: 'no rgid' }, { rgid: 'rg-2', title: 'kept' }],
    });
    assert.deepEqual(
        body?.follows.map((f) => f.mbid),
        [MBID],
    );
    assert.deepEqual(
        body?.releases.map((r) => r.rgid),
        ['rg-2'],
    );
});

test('types_keep_the_three_this_app_knows_and_default_to_albums_and_eps', () => {
    const body = followsBody({
        follows: [{ mbid: MBID, types: ['Album', 'Broadcast', 'Single', 7] }, { mbid: MBID_2 }],
    });
    assert.deepEqual(body?.follows[0].types, ['Album', 'Single']);
    // lb-bot's own default when it sends nothing usable.
    assert.deepEqual(body?.follows[1].types, ['Album', 'EP']);
});

test('absent_envelope_fields_read_with_their_defaults', () => {
    const body = followsBody({ follows: [], releases: [] });
    assert.deepEqual(body, {
        autoAddOn: true,
        autoMeans: 'add',
        checkedAt: null,
        follows: [],
        intervalSeconds: 86400,
        lastError: '',
        lastErrorAt: null,
        max: 500,
        releases: [],
    });
    assert.equal(followsBody({ autoMeans: 'list' })?.autoMeans, 'list');
    assert.equal(followsBody({ autoMeans: 'maybe' })?.autoMeans, 'add');
    assert.equal(
        followsBody({ lastError: 'boom', lastErrorAt: 1_764_000_100 })?.lastErrorAt,
        1_764_000_100,
    );
});

test('a_body_that_is_not_an_object_is_no_answer', () => {
    assert.equal(followsBody(null), null);
    assert.equal(followsBody('nope'), null);
    assert.equal(followsBody([]), null);
});

test('a_write_sends_only_the_keys_given', () => {
    assert.deepEqual(followsSetBody({ mbid: MBID, name: 'Radiohead' }), {
        mbid: MBID,
        name: 'Radiohead',
    });
    assert.deepEqual(followsSetBody({ auto: true, mbid: MBID }), { auto: true, mbid: MBID });
    assert.deepEqual(followsSetBody({ mbid: MBID, types: ['Album', 'Single'] }), {
        mbid: MBID,
        types: ['Album', 'Single'],
    });
    // A name is cut at lb-bot's 200 characters; an empty one is not sent.
    assert.equal(followsSetBody({ mbid: MBID, name: 'x'.repeat(300) }).name?.length, 200);
    assert.deepEqual(followsSetBody({ mbid: MBID, name: '  ' }), { mbid: MBID });
});
