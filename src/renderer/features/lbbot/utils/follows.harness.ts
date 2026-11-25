import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
    FOLLOW_LABELS,
    FOLLOW_STOP,
    followControlSlot,
    followedMbids,
    followLastLine,
    followReleaseWords,
    followsAfterWrite,
    followsQueryKey,
    followsShown,
    followsStatusLine,
    followSwitchLine,
    followToggleType,
    followTypesWords,
    followWishlistLine,
    isFollowed,
} from './follows.ts';

/**
 * Follow an artist (I-007), Task D1:
 *   node --test src/renderer/features/lbbot/utils/follows.harness.ts
 *
 * "Followed" is the app's own mark (contract Ruling 2): a Fresh row is followed when one of its
 * `artistMbids` is in the caller's follows, read from `GET /lb/follows`. Fresh's body carries no
 * per-user field.
 */

const A = 'a74b1b7f-71a5-4011-9441-d0b5e4122711';
const B = '8bfac288-ccc5-448d-9573-c33ea2aa5c30';
const C = '0383dadf-2a4e-4d10-a46a-e9e041da8eb3';

const follows = (...mbids: string[]) => ({
    follows: mbids.map((mbid) => ({ mbid })),
});

test('followedMbids: the set of the caller follows, empty for no answer', () => {
    assert.deepEqual([...followedMbids(follows(A, B))].sort(), [A, B].sort());
    assert.equal(followedMbids(null).size, 0);
    assert.equal(followedMbids(undefined).size, 0);
    assert.equal(followedMbids(follows()).size, 0);
});

test('isFollowed: any credited artist counts, a co-credit included (Ruling 6 shows it)', () => {
    const set = followedMbids(follows(A));
    assert.equal(isFollowed({ artistMbids: [A] }, set), true);
    // A collaboration: the followed artist credited second still shows under Following.
    assert.equal(isFollowed({ artistMbids: [C, A] }, set), true);
    assert.equal(isFollowed({ artistMbids: [B, C] }, set), false);
    assert.equal(isFollowed({ artistMbids: [] }, set), false);
    // Case does not decide it.
    assert.equal(isFollowed({ artistMbids: [A.toUpperCase()] }, set), true);
    assert.equal(isFollowed({ artistMbids: [A] }, new Set()), false);
});

test('followsQueryKey: one per role and account (the answer is the caller own)', () => {
    assert.deepEqual(followsQueryKey(true, 'alice'), ['lbbot', 'follows', 'admin', 'alice']);
    assert.deepEqual(followsQueryKey(false, 'bob'), ['lbbot', 'follows', 'user', 'bob']);
    assert.notDeepEqual(followsQueryKey(false, 'bob'), followsQueryKey(false, 'carol'));
});

test('followsAfterWrite: a write answer replaces the cache, a refusal leaves it', () => {
    const before = { follows: [] } as never;
    const after = { follows: [{ mbid: A }] } as never;
    assert.equal(followsAfterWrite(before, { data: after, ok: true }), after);
    assert.equal(followsAfterWrite(before, { data: null, ok: false }), before);
    assert.equal(followsAfterWrite(undefined, { data: null, ok: false }), undefined);
});

// The hooks are not pure: their wiring is pinned by reading the source (as
// `listenbrainz-reads-wiring.harness.ts` does).
const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const hook = (src: string, name: string) => {
    const match = new RegExp(`export const ${name} = [\\s\\S]*?\\n};`).exec(src);
    assert.ok(match, name);
    return match[0];
};

test('the_follows_read_is_strictly_announced_keyed_per_account_and_marks_an_older_lbbot', () => {
    const src = read('../hooks/use-lbbot.ts');
    const body = hook(src, 'useLbBotFollows');
    // Strict: a hub that advertises nothing predates follows (point 5: no control, no scope).
    const supported = hook(src, 'useFollowsSupported');
    assert.match(supported, /useHubAnnounces\('GET \/lb\/follows'\)/);
    assert.doesNotMatch(supported, /useHubSupports\(/);
    assert.match(supported, /!older/);
    assert.match(body, /useFollowsSupported\(\)/);
    assert.match(body, /useFollowsQueryKey\(\)/);
    assert.match(body, /staleTime: 60 \* 1000/);
    assert.match(body, /refetchOnWindowFocus: true/);
    // A null answer (the route is not there) marks lb-bot older; a welcome clears it.
    assert.match(body, /markFollowsOlder\(\)/);
    const welcome = hook(src, 'adoptLbBotWelcome');
    assert.match(welcome, /FOLLOWS_OLDER_KEY/);
});

test('each_write_settles_the_cache_from_its_answer_and_rereads_fresh', () => {
    const src = read('../hooks/use-lbbot.ts');
    const body = hook(src, 'useFollowActions');
    assert.match(body, /followsAfterWrite\(/);
    assert.match(body, /\['lbbot', 'fresh-releases'\]/);
    // Only a refusal says anything.
    assert.match(body, /if \(!result\.ok\)/);
    assert.match(body, /toast\.error\(/);
    for (const name of ['follow', 'update', 'unfollow']) {
        assert.match(body, new RegExp(`const ${name} = useCallback`), name);
    }
});

// Task D2: the follows page's words, pure.
test('followTypesWords: the follow types as a phrase', () => {
    assert.equal(followTypesWords(['Album', 'EP']), 'Albums and EPs');
    assert.equal(followTypesWords(['Album', 'EP', 'Single']), 'Albums, EPs and Singles');
    assert.equal(followTypesWords(['Single']), 'Singles');
    assert.equal(followTypesWords(['EP', 'Album']), 'Albums and EPs');
});

test('followLastLine: coming, out, or nothing seen yet', () => {
    assert.equal(followLastLine(null), 'Nothing seen yet');
    const last = { releaseDate: '2026-12-01', rgid: 'r', title: 'Soon', type: 'Album' };
    assert.equal(followLastLine({ ...last, state: 'upcoming' }), 'Coming 2026-12-01: Soon');
    assert.equal(followLastLine({ ...last, state: 'added' }), 'Out 2026-12-01: Soon');
    assert.equal(followLastLine({ ...last, state: 'out' }), 'Out 2026-12-01: Soon');
});

test('followReleaseWords: each state in words; the note only for waiting and owned', () => {
    const r = (state: string, note = '') => ({ note, state }) as never;
    assert.deepEqual(followReleaseWords(r('upcoming')), { note: '', words: 'Coming' });
    assert.deepEqual(followReleaseWords(r('out')), { note: '', words: 'Out' });
    // An added release's note is a code (`already_on_list`), never shown.
    assert.deepEqual(followReleaseWords(r('added', 'already_on_list')), {
        note: '',
        words: 'On the wishlist',
    });
    // A non-admin's automatic add is an ask (Ruling 1): the wishlist row says which.
    assert.deepEqual(followReleaseWords(r('added'), 'asked'), { note: '', words: 'Asked for' });
    assert.deepEqual(followReleaseWords(r('added'), 'wanted'), {
        note: '',
        words: 'On the wishlist',
    });
    assert.deepEqual(followReleaseWords(r('removed', 'x')), {
        note: '',
        words: 'Removed from the wishlist',
    });
    assert.deepEqual(followReleaseWords(r('owned', 'Part of it is in the library.')), {
        note: 'Part of it is in the library.',
        words: 'In your library',
    });
    assert.deepEqual(followReleaseWords(r('waiting', 'Waiting for the next check.')), {
        note: '',
        words: 'Waiting: Waiting for the next check.',
    });
    assert.deepEqual(followReleaseWords(r('waiting')), { note: '', words: 'Waiting' });
});

test('followsStatusLine: a failure says so and that nothing was added; else when it checked', () => {
    const fmt = {
        clock: (s: number) => `clock(${s})`,
        relative: (s: number) => `rel(${s})`,
    };
    const base = { checkedAt: 100, lastError: '', lastErrorAt: null };
    assert.equal(followsStatusLine(base, fmt), 'Checked rel(100).');
    assert.equal(
        followsStatusLine({ ...base, lastError: 'timeout', lastErrorAt: 200 }, fmt),
        'ListenBrainz did not answer at clock(200). Nothing was added.',
    );
    // A cleared error (no time) is not a failure line.
    assert.equal(
        followsStatusLine({ ...base, lastError: '', lastErrorAt: 200 }, fmt),
        'Checked rel(100).',
    );
    // Before the first check since lb-bot started: nothing is claimed.
    assert.equal(followsStatusLine({ ...base, checkedAt: null }, fmt), '');
});

test('followsShown: an unfollowed row keeps its place, dimmed, until the page is left', () => {
    const f = (mbid: string) => ({ mbid });
    const before = [f('a'), f('b'), f('c')];
    // b unfollowed: the answer no longer has it; the page keeps it where it was.
    const gone = new Map([['b', { follow: f('b'), index: 1 }]]);
    assert.deepEqual(followsShown([f('a'), f('c')], gone), [
        { follow: f('a'), gone: false },
        { follow: f('b'), gone: true },
        { follow: f('c'), gone: false },
    ]);
    // Followed again: the answer has it, so it is an ordinary row (not twice).
    assert.deepEqual(
        followsShown(before, gone).map((r) => [r.follow.mbid, r.gone]),
        [
            ['a', false],
            ['b', false],
            ['c', false],
        ],
    );
    // Every row unfollowed: all still shown, in their order.
    const all = new Map([
        ['a', { follow: f('a'), index: 0 }],
        ['c', { follow: f('c'), index: 2 }],
    ]);
    assert.deepEqual(
        followsShown([], all).map((r) => r.follow.mbid),
        ['a', 'c'],
    );
});

// Task D3: the Follow control and the wishlist line, pure.
test('followControlSlot: absent without support or an MBID, reserved while the read is out', () => {
    const data = { follows: [] };
    assert.equal(followControlSlot({ data, mbid: A, supported: false }), 'absent');
    assert.equal(followControlSlot({ data, mbid: '', supported: true }), 'absent');
    assert.equal(followControlSlot({ data, mbid: null, supported: true }), 'absent');
    // Its place kept, unseen, so the answer landing moves nothing.
    assert.equal(followControlSlot({ data: undefined, mbid: A, supported: true }), 'reserved');
    assert.equal(followControlSlot({ data: null, mbid: A, supported: true }), 'absent');
    assert.equal(followControlSlot({ data, mbid: A, supported: true }), 'shown');
});

test('the control words and the switch line are the contract copy', () => {
    assert.deepEqual(FOLLOW_LABELS, { follow: 'Follow', following: 'Following' });
    assert.equal(
        followSwitchLine('add'),
        'Each new album goes on the wishlist on its release day.',
    );
    assert.equal(
        followSwitchLine('ask'),
        'Each new album is asked for on its release day. An admin approves it.',
    );
    assert.equal(
        followSwitchLine('list'),
        'Each new album goes on the wishlist on its release day, saved for when this server can get albums.',
    );
    assert.equal(FOLLOW_STOP, 'Adding by itself is turned off on this server.');
});

test('followToggleType: toggles a type, never leaves none, keeps the order', () => {
    assert.deepEqual(followToggleType(['Album', 'EP'], 'Single'), ['Album', 'EP', 'Single']);
    assert.deepEqual(followToggleType(['Album', 'EP'], 'Album'), ['EP']);
    assert.deepEqual(followToggleType(['EP'], 'EP'), ['EP']);
    assert.deepEqual(followToggleType(['Single'], 'Album'), ['Album', 'Single']);
});

test('followWishlistLine: mine, an admin on another row, nothing else', () => {
    const row = (viaFollow: boolean, mine: boolean, addedBy = '') => ({ addedBy, mine, viaFollow });
    assert.equal(
        followWishlistLine(row(true, true), false),
        'Added by itself: you follow this artist.',
    );
    assert.equal(
        followWishlistLine(row(true, true, 'alice'), true),
        'Added by itself: you follow this artist.',
    );
    assert.equal(followWishlistLine(row(true, false, 'bob'), true), 'Added by itself for bob.');
    // A non-admin never sees another's row named; no viaFollow, no line.
    assert.equal(followWishlistLine(row(true, false, 'bob'), false), null);
    assert.equal(followWishlistLine(row(true, false, ''), true), null);
    assert.equal(followWishlistLine(row(false, true), true), null);
});

test('the_artist_pages_carry_the_follow_control_and_the_wishlist_says_why (grep-only)', () => {
    const owned = read('../../artists/components/album-artist-detail-header.tsx');
    assert.match(owned, /useFollowHeroAction\(/);
    // The effective MBID (an override wins), as every lb-bot call for the artist uses.
    assert.match(owned, /useFollowHeroAction\(\{[\s\S]*?mbid: mbzId/);
    const control = read('../components/follow-control.tsx');
    assert.match(control, /key: 'follow'/);
    // Its place kept while the read is out; one width for both labels; outline / filled.
    assert.match(control, /reserved: slot === 'reserved'/);
    assert.match(control, /sizer: FOLLOW_LABELS\.following/);
    assert.match(control, /variant: following \? 'filled' : 'outline'/);
    assert.match(control, /<DropdownMenu/);
    const external = read('../routes/lbbot-external-artist-route.tsx');
    assert.match(external, /<FollowButton/);
    assert.match(external, /<GetArtistButton/);
    const hero = read('../../shared/components/hero-actions.tsx');
    assert.match(hero, /action\.menu/);
    assert.match(hero, /action\.sizer/);
    // Both places a wishlist row's words are drawn say why a follow added it.
    assert.match(read('../components/wishlist-list.tsx'), /followWishlistLine\(/);
});
