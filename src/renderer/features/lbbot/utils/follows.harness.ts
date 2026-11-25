import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { followedMbids, followsAfterWrite, followsQueryKey, isFollowed } from './follows.ts';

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
