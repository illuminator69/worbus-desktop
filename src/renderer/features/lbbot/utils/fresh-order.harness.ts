import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
    FRESH_SCOPE_WORDS,
    FRESH_SHELF_SIZE,
    FRESH_TYPE_WORDS,
    freshBuckets,
    freshCoverUrl,
    freshScopeInEffect,
    freshShelf,
    freshShelfReason,
    freshTileTarget,
    freshTypeBucket,
    WEEK_BUCKETS,
    weekBucketFor,
} from './fresh-order.ts';

/**
 * B-286:  node --test src/renderer/features/lbbot/utils/fresh-order.harness.ts
 *
 * Home's and Discover's Fresh shelf kept owned artists' rows in feed order from a fixed 30-day
 * window, while the Fresh page read the persisted filters (window, scope, type, sort) and ordered
 * its rows in week buckets or A-Z. The page's ordering is now one pure function, and the shelf is
 * the first N rows of the very same answer, read from the same store and the same query key.
 */

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

const NOW = Date.parse('2026-10-30T12:00:00Z');

interface Row {
    artist: string;
    artistMbids?: string[];
    artistOwned: boolean;
    artistPlays?: number;
    hasCover?: boolean;
    releaseAlbumId?: string;
    releaseDate: string;
    releaseGroupMbid?: string;
    releaseName: string;
    type: string;
}

const row = (artist: string, releaseDate: string, patch: Partial<Row> = {}): Row => ({
    artist,
    artistOwned: true,
    releaseDate,
    releaseName: `${artist} LP`,
    type: 'Album',
    ...patch,
});

// A feed covering every case: every week bucket, an undated row, owned and unowned artists, plays
// on some rows, every type including an empty and an unknown one. In feed order (not the page's).
const FEED: Row[] = [
    row('Earl', '2026-09-01', { artistPlays: 3 }),
    row('Undated', '', { type: '' }),
    row('Thea', '2026-10-28', { artistOwned: false, artistPlays: 40, type: 'EP' }),
    row('Upco', '2026-11-05', { type: 'Single' }),
    row('Lars', '2026-10-20', { artistPlays: 12, type: 'single' }),
    row('Twon', '2026-10-14', { type: 'Broadcast' }),
    row('Abel', '2026-10-28', { type: 'ep' }),
    row('Thri', '2026-10-08', { artistOwned: false }),
    row('Zed', '2026-10-29', { artistOwned: false, type: '' }),
];

const names = (rows: readonly Row[]) => rows.map((r) => r.artist);
const flat = (buckets: { releases: Row[] }[]) => buckets.flatMap((b) => b.releases);

test('weekBucketFor: upcoming, this week back to three weeks, and an undated row sinks to Earlier', () => {
    assert.deepEqual(
        [
            '2026-11-05',
            '2026-10-28',
            '2026-10-20',
            '2026-10-14',
            '2026-10-08',
            '2026-09-01',
            '',
            'x',
        ].map((date) => weekBucketFor(date, NOW)),
        [
            'Upcoming',
            'This week',
            'Last week',
            '2 weeks ago',
            '3 weeks ago',
            'Earlier',
            'Earlier',
            'Earlier',
        ],
    );
    assert.deepEqual(
        [...WEEK_BUCKETS],
        ['Upcoming', 'This week', 'Last week', '2 weeks ago', '3 weeks ago', 'Earlier'],
    );
});

test('freshTypeBucket: the three known types any case, everything else (empty too) is other', () => {
    assert.equal(freshTypeBucket('Album'), 'album');
    assert.equal(freshTypeBucket('EP'), 'ep');
    assert.equal(freshTypeBucket('single'), 'single');
    assert.equal(freshTypeBucket(''), 'other');
    assert.equal(freshTypeBucket('Broadcast'), 'other');
    assert.equal(freshTypeBucket(undefined), 'other');
});

test('newest: week buckets newest first, newest first inside a bucket, the artist breaking ties', () => {
    const buckets = freshBuckets(FEED, { scope: 'all', sort: 'newest', type: 'all' }, NOW);
    assert.deepEqual(
        buckets.map((b) => [b.label, names(b.releases)]),
        [
            ['Upcoming', ['Upco']],
            ['This week', ['Zed', 'Abel', 'Thea']],
            ['Last week', ['Lars']],
            ['2 weeks ago', ['Twon']],
            ['3 weeks ago', ['Thri']],
            ['Earlier', ['Earl', 'Undated']],
        ],
    );
});

test('scope: mine keeps owned artists, all keeps every row', () => {
    const mine = freshBuckets(FEED, { scope: 'mine', sort: 'newest', type: 'all' }, NOW);
    assert.deepEqual(names(flat(mine)), ['Upco', 'Abel', 'Lars', 'Twon', 'Earl', 'Undated']);
    assert.equal(
        flat(freshBuckets(FEED, { scope: 'all', sort: 'newest', type: 'all' }, NOW)).length,
        9,
    );
});

test('plays: one unlabelled bucket, most played first, whatever the sort says', () => {
    for (const sort of ['newest', 'artist'] as const) {
        const buckets = freshBuckets(FEED, { scope: 'plays', sort, type: 'all' }, NOW);
        assert.deepEqual(
            buckets.map((b) => [b.label, names(b.releases)]),
            [['', ['Thea', 'Lars', 'Earl']]],
        );
    }
});

test('a stored plays scope with no plays data reads as mine, on the shelf as on the page', () => {
    const noPlays = FEED.map((r) => ({ ...r, artistPlays: undefined }));
    assert.equal(freshScopeInEffect(noPlays, 'plays'), 'mine');
    assert.equal(freshScopeInEffect(FEED, 'plays'), 'plays');
    assert.deepEqual(
        freshBuckets(noPlays, { scope: 'plays', sort: 'newest', type: 'all' }, NOW),
        freshBuckets(noPlays, { scope: 'mine', sort: 'newest', type: 'all' }, NOW),
    );
    assert.deepEqual(
        freshShelf(noPlays, { scope: 'plays', sort: 'newest', type: 'all' }, NOW),
        freshShelf(noPlays, { scope: 'mine', sort: 'newest', type: 'all' }, NOW),
    );
});

test('type: each bucket, other catching the empty and the unknown types', () => {
    const of = (type: 'album' | 'ep' | 'other' | 'single') =>
        names(flat(freshBuckets(FEED, { scope: 'all', sort: 'newest', type }, NOW)));
    assert.deepEqual(of('album'), ['Thri', 'Earl']);
    assert.deepEqual(of('ep'), ['Abel', 'Thea']);
    assert.deepEqual(of('single'), ['Upco', 'Lars']);
    assert.deepEqual(of('other'), ['Zed', 'Twon', 'Undated']);
});

test('artist: one unlabelled A-Z bucket, the release name breaking ties', () => {
    const rows = [...FEED, row('Abel', '2026-01-01', { releaseName: 'Abel Early' })];
    const buckets = freshBuckets(rows, { scope: 'all', sort: 'artist', type: 'all' }, NOW);
    assert.equal(buckets.length, 1);
    assert.equal(buckets[0].label, '');
    assert.deepEqual(
        buckets[0].releases.map((r) => r.releaseName),
        [
            'Abel Early',
            'Abel LP',
            'Earl LP',
            'Lars LP',
            'Thea LP',
            'Thri LP',
            'Twon LP',
            'Undated LP',
            'Upco LP',
            'Zed LP',
        ],
    );
});

test('nothing: no rows, or a filter leaving none, is no bucket at all', () => {
    assert.deepEqual(
        freshBuckets(undefined, { scope: 'all', sort: 'newest', type: 'all' }, NOW),
        [],
    );
    assert.deepEqual(
        freshBuckets(
            [row('Only', '2026-10-28', { artistOwned: false })],
            {
                scope: 'mine',
                sort: 'newest',
                type: 'all',
            },
            NOW,
        ),
        [],
    );
    assert.deepEqual(freshShelf([], { scope: 'all', sort: 'newest', type: 'all' }, NOW), []);
});

test('theShelfIsThePagesFirstRows, against ids written out by hand', () => {
    // Each expectation is the page's order read off the FEED above by hand, not computed from
    // freshBuckets, so a change to the page's order shows here as a change to the shelf.
    const shelf = (filters: Parameters<typeof freshShelf>[1], size?: number) =>
        names(freshShelf(FEED, filters, NOW, size));
    // Defaults (mine, newest, all): owned artists, week buckets newest first.
    assert.deepEqual(shelf({ scope: 'mine', sort: 'newest', type: 'all' }, 4), [
        'Upco',
        'Abel',
        'Lars',
        'Twon',
    ]);
    // All: the unowned artists join, Zed newest of this week.
    assert.deepEqual(shelf({ scope: 'all', sort: 'newest', type: 'all' }, 4), [
        'Upco',
        'Zed',
        'Abel',
        'Thea',
    ]);
    // Plays: most played first, rows without plays dropped.
    assert.deepEqual(shelf({ scope: 'plays', sort: 'newest', type: 'all' }), [
        'Thea',
        'Lars',
        'Earl',
    ]);
    // EP, and A-Z, and the empty type under other.
    assert.deepEqual(shelf({ scope: 'all', sort: 'newest', type: 'ep' }), ['Abel', 'Thea']);
    assert.deepEqual(shelf({ scope: 'all', sort: 'artist', type: 'all' }, 3), [
        'Abel',
        'Earl',
        'Lars',
    ]);
    assert.deepEqual(shelf({ scope: 'mine', sort: 'artist', type: 'single' }), ['Lars', 'Upco']);
    assert.deepEqual(shelf({ scope: 'all', sort: 'newest', type: 'other' }), [
        'Zed',
        'Twon',
        'Undated',
    ]);
    // A filter leaving nothing.
    assert.deepEqual(shelf({ scope: 'plays', sort: 'newest', type: 'ep' }), ['Thea']);
    assert.deepEqual(shelf({ scope: 'mine', sort: 'newest', type: 'ep' }), ['Abel']);
    assert.deepEqual(
        names(
            freshShelf(
                [row('Only', '2026-10-28', { artistOwned: false })],
                { scope: 'mine', sort: 'newest', type: 'all' },
                NOW,
            ),
        ),
        [],
    );

    // The shelf's cut: 25 rows A-Z from a feed in reverse order, the first 20 written out.
    const letters = 'YXWVUTSRQPONMLKJIHGFEDCBA'.split('');
    const long = letters.map((letter) => row(letter, '2026-10-20'));
    assert.equal(FRESH_SHELF_SIZE, 20);
    assert.deepEqual(names(freshShelf(long, { scope: 'mine', sort: 'artist', type: 'all' }, NOW)), [
        'A',
        'B',
        'C',
        'D',
        'E',
        'F',
        'G',
        'H',
        'I',
        'J',
        'K',
        'L',
        'M',
        'N',
        'O',
        'P',
        'Q',
        'R',
        'S',
        'T',
    ]);
});

test('aTileWithNoReleaseGroupOpensNothing', () => {
    // The page's guard, now shared: an owned album opens the library album, a release group the
    // virtual page, and a row with neither opens nothing and offers no acquire (R18 review M-8).
    assert.deepEqual(freshTileTarget({ releaseAlbumId: 'al-1', releaseGroupMbid: 'rg-1' }), {
        albumId: 'al-1',
        kind: 'library',
    });
    assert.deepEqual(freshTileTarget({ releaseAlbumId: '', releaseGroupMbid: 'rg-1' }), {
        kind: 'external',
        rgid: 'rg-1',
    });
    assert.equal(freshTileTarget({ releaseAlbumId: '', releaseGroupMbid: '' }), null);
    // Both the page and the shelf read it (grep-only).
    const shelf = read('../../discover/components/fresh-row.tsx');
    const page = read('../routes/lbbot-fresh-route.tsx');
    assert.match(shelf, /freshTileTarget\(/);
    assert.match(page, /freshTileTarget\(/);
    // Get, the shelf's and the page's one control, and the shelf's click wait for a target (grep-only).
    assert.match(
        read('../../discover/components/fresh-acquire.tsx'),
        /target\?\.kind !== 'external' \|\| release\.releaseOwned\) return null/,
    );
    for (const file of [shelf, page]) {
        assert.match(file, /action=\{<FreshAcquire release=\{release\} \/>\}/);
    }
    assert.match(shelf, /onClick=\{\s*target\s*\? \(\) =>/);
});

test('theReasonFollowsTheScopeAndNamesAWindowThatIsNot30Days', () => {
    assert.equal(freshShelfReason('mine', 30), FRESH_SCOPE_WORDS.mine.reason);
    assert.match(freshShelfReason('mine', 30), /artists already in your library/);
    assert.doesNotMatch(freshShelfReason('all', 30), /in your library/);
    assert.doesNotMatch(freshShelfReason('plays', 30), /already in your library/);
    assert.doesNotMatch(freshShelfReason('mine', 30), /days/);
    assert.match(freshShelfReason('all', 7), /7 days/);
    assert.match(freshShelfReason('plays', 90), /90 days/);
    // A type filter is named too, so a shelf of EPs says why it has no albums (M-9).
    assert.equal(freshShelfReason('mine', 30, 'all'), FRESH_SCOPE_WORDS.mine.reason);
    assert.equal(freshShelfReason('mine', 30, 'ep'), `${FRESH_SCOPE_WORDS.mine.reason} · EPs`);
    assert.equal(
        freshShelfReason('all', 7, 'single'),
        `${FRESH_SCOPE_WORDS.all.reason} in the last 7 days · Singles`,
    );
    assert.deepEqual(FRESH_TYPE_WORDS, {
        album: 'Albums',
        all: 'All',
        ep: 'EPs',
        other: 'Other',
        single: 'Singles',
    });
    // The page's scope chips read the same words.
    assert.deepEqual(
        Object.values(FRESH_SCOPE_WORDS)
            .map((w) => w.label)
            .sort(),
        ['All', 'Artists you follow', 'Artists you play', 'Your artists'],
    );
});

test('thePageAndTheShelfReadTheSameFunctionsAndTheSameQuery', () => {
    const page = read('../routes/lbbot-fresh-route.tsx');
    assert.match(page, /freshBuckets\(/);
    assert.match(page, /FRESH_SCOPE_WORDS/);
    assert.match(page, /FRESH_TYPE_WORDS/);
    // One spelling of the scope rule: the page asks freshScopeInEffect, as the shelf does (M-11).
    assert.match(page, /freshScopeInEffect\(data\?\.releases, storedScope, followed/);
    assert.doesNotMatch(page, /scopeInEffect\(storedScope/);
    // The ordering lives in one place now.
    assert.doesNotMatch(page, /const weekBucketFor|const WEEK_BUCKETS|const typeBucket/);
    assert.doesNotMatch(page, /'Your artists'|'Artists you play'/);

    const shelf = read('../../discover/components/fresh-row.tsx');
    assert.match(shelf, /freshShelf\(/);
    assert.match(shelf, /freshScopeInEffect\(/);
    assert.match(shelf, /freshShelfReason\(scope, days, type\)/);
    // Follow an artist (I-007): the shelf reads the same follows set as the page.
    assert.match(shelf, /freshScopeInEffect\(data\?\.releases, storedScope, followed/);
    for (const hook of ['useFreshDays', 'useFreshScope', 'useFreshSort', 'useFreshType']) {
        assert.match(shelf, new RegExp(`${hook}\\(\\)`), hook);
    }
    // The page's query key for the window, never a second fixed window.
    assert.match(shelf, /useLbBotFreshReleases\(days\)/);
    assert.doesNotMatch(shelf, /useLbBotFreshReleases\(30\)/);
    assert.doesNotMatch(shelf, /\.filter\(\(r\) => r\.artistOwned\)/);
    // A placeholder answer (the previous window) is held dimmed, never shown as this window's, and
    // dropped when lb-bot cannot answer, as on the page.
    assert.match(shelf, /isPlaceholderData/);
    assert.match(shelf, /switching && !available \? undefined : query\.data/);
    assert.match(shelf, /isStale=\{switching\}/);
});

// The cover fix (2026-11-21): lb-bot says which releases have Cover Art Archive art (`hasCover`).
test('freshCoverUrl: no art is no URL, unknown keeps the URL', () => {
    assert.equal(freshCoverUrl({ coverUrl: 'u', hasCover: false }), null);
    assert.equal(freshCoverUrl({ coverUrl: 'u' }), 'u');
    assert.equal(freshCoverUrl({ coverUrl: 'u', hasCover: true }), 'u');
    assert.equal(freshCoverUrl({ coverUrl: '', hasCover: true }), null);
    assert.equal(freshCoverUrl({ coverUrl: '' }), null);
});

test('freshShelf: skips releases without art, keeping the page order', () => {
    const rows = [
        row('Aa', '2026-10-28'),
        row('Bb', '2026-10-27', { hasCover: false }),
        row('Cc', '2026-10-26', { hasCover: true }),
        row('Dd', '2026-10-25'),
    ];
    const filters = { scope: 'all', sort: 'newest', type: 'all' } as const;
    assert.deepEqual(
        freshShelf(rows, filters, NOW, 2).map((r) => r.artist),
        ['Aa', 'Cc'],
    );
    // The page still lists every release.
    assert.equal(freshBuckets(rows, filters, NOW).flatMap((b) => b.releases).length, 4);
});

test('freshShelf: unknown art is kept', () => {
    const rows = [row('Aa', '2026-10-28'), row('Bb', '2026-10-27'), row('Cc', '2026-10-26')];
    const filters = { scope: 'all', sort: 'newest', type: 'all' } as const;
    assert.deepEqual(
        freshShelf(rows, filters, NOW, 2).map((r) => r.artist),
        ['Aa', 'Bb'],
    );
});

test("freshShelf: when no row has art, the shelf is the page's first rows", () => {
    const rows = [
        row('Aa', '2026-10-28', { hasCover: false }),
        row('Bb', '2026-10-27', { hasCover: false }),
        row('Cc', '2026-10-26', { hasCover: false }),
    ];
    const filters = { scope: 'all', sort: 'newest', type: 'all' } as const;
    assert.deepEqual(
        freshShelf(rows, filters, NOW, 2).map((r) => r.artist),
        ['Aa', 'Bb'],
    );
});

test('the Fresh page, the Fresh shelf and the Discover stack ask freshCoverUrl for their cover', () => {
    for (const path of [
        '../routes/lbbot-fresh-route.tsx',
        '../../discover/components/fresh-row.tsx',
    ]) {
        const src = read(path);
        assert.match(src, /imageUrl=\{freshCoverUrl\((release|album)\)\}/, path);
        assert.doesNotMatch(src, /imageUrl=\{(release|album)\.coverUrl/, path);
    }
    // The stack's card draws a fresh release's art through the same function (a card of any other
    // source keeps the source's own `coverUrl`).
    assert.match(
        read('../../discover/components/stack-cards.tsx'),
        /e\.target\.kind === 'release' \? freshCoverUrl\(e\.target\.release\)/,
    );
});

// B-542: two releases of one release group (an edition and its reissue) each took a shelf tile on
// Home and Discover; Android's `freshShelfReleases` keeps one per group. The shelf keeps the first
// row of each group in the page's order, before the art filter and the size cut. The page is
// unchanged: it lists every row.
test('freshShelf: two rows of one release group are one tile, the first in page order', () => {
    // Feed order puts the older edition first; the page (newest first) puts the reissue first.
    const rows = [
        row('Aa', '2026-10-20', { releaseGroupMbid: 'rg-1', releaseName: 'Walk Fresh 08' }),
        row('Bb', '2026-10-27', { releaseGroupMbid: 'rg-2' }),
        row('Aa', '2026-10-28', {
            releaseGroupMbid: 'rg-1',
            releaseName: 'Walk Fresh 08 (Deluxe)',
        }),
    ];
    const filters = { scope: 'all', sort: 'newest', type: 'all' } as const;
    assert.deepEqual(
        freshShelf(rows, filters, NOW).map((r) => r.releaseName),
        ['Walk Fresh 08 (Deluxe)', 'Bb LP'],
    );
    // The page still lists both editions.
    assert.equal(freshBuckets(rows, filters, NOW).flatMap((b) => b.releases).length, 3);
});

test('freshShelf: after the group rule the art filter still fills the shelf to its size', () => {
    // 30 rows A-Z (N00..N29): N00..N09 come in pairs of one group, N13 and N16 have no art. The
    // shelf is the first 20 rows that open a new group and have art, written out by hand.
    const rows = Array.from({ length: 30 }, (_, i) => {
        const name = `N${String(i).padStart(2, '0')}`;
        return row(name, '2026-10-20', {
            hasCover: name === 'N13' || name === 'N16' ? false : undefined,
            releaseGroupMbid: i < 10 ? `rg-pair-${Math.floor(i / 2)}` : `rg-${name}`,
        });
    });
    const shelf = freshShelf(rows, { scope: 'all', sort: 'artist', type: 'all' }, NOW);
    assert.equal(FRESH_SHELF_SIZE, 20);
    assert.deepEqual(
        shelf.map((r) => r.artist),
        ['N00', 'N02', 'N04', 'N06', 'N08', 'N10', 'N11', 'N12', 'N14', 'N15'].concat([
            'N17',
            'N18',
            'N19',
            'N20',
            'N21',
            'N22',
            'N23',
            'N24',
            'N25',
            'N26',
        ]),
    );
});

test('freshShelf: rows without a release group are all kept (an older lb-bot body)', () => {
    const rows = [
        row('Aa', '2026-10-28', { releaseName: 'Same' }),
        row('Bb', '2026-10-27', { releaseGroupMbid: '', releaseName: 'Same' }),
        row('Cc', '2026-10-26', { releaseGroupMbid: 'rg-1' }),
        row('Dd', '2026-10-25', { releaseGroupMbid: '' }),
        row('Ee', '2026-10-24', { releaseGroupMbid: 'rg-1' }),
    ];
    assert.deepEqual(
        freshShelf(rows, { scope: 'all', sort: 'newest', type: 'all' }, NOW).map((r) => r.artist),
        ['Aa', 'Bb', 'Cc', 'Dd'],
    );
});

test('freshShelf: a row with no release group is one per library album, as on Android', () => {
    // Review (B-542, Info 4): Android keys a row `releaseGroupMbid.ifBlank { releaseAlbumId }`. A row
    // with neither is kept (the plan: rows without a group keep their place).
    const rows = [
        row('Aa', '2026-10-28', { releaseAlbumId: 'al-1', releaseName: 'Edition' }),
        row('Bb', '2026-10-27', { releaseAlbumId: 'al-2', releaseGroupMbid: '' }),
        row('Aa', '2026-10-26', { releaseAlbumId: 'al-1', releaseName: 'Other edition' }),
        row('Cc', '2026-10-25'),
        row('Dd', '2026-10-24', { releaseAlbumId: '', releaseGroupMbid: '' }),
        row('Ee', '2026-10-23', { releaseAlbumId: 'al-1', releaseGroupMbid: 'rg-1' }),
        row('Ff', '2026-10-22', { releaseAlbumId: 'al-9', releaseGroupMbid: 'rg-1' }),
    ];
    assert.deepEqual(
        freshShelf(rows, { scope: 'all', sort: 'newest', type: 'all' }, NOW).map(
            (r) => `${r.artist} ${r.releaseName}`,
        ),
        ['Aa Edition', 'Bb Bb LP', 'Cc Cc LP', 'Dd Dd LP', 'Ee Ee LP'],
    );
});

// Follow an artist (I-007), Task D2: the fourth scope, "Artists you follow".
const FOLLOWED = 'a74b1b7f-71a5-4011-9441-d0b5e4122711';
const OTHER = '8bfac288-ccc5-448d-9573-c33ea2aa5c30';
const FOLLOW_FEED: Row[] = [
    row('Solo', '2026-10-28', { artistMbids: [FOLLOWED], artistOwned: false }),
    // A co-credit: the followed artist second. Shown under Following (added only by hand).
    row('Duet', '2026-10-27', { artistMbids: [OTHER, FOLLOWED] }),
    row('Else', '2026-10-29', { artistMbids: [OTHER] }),
    row('Nomb', '2026-10-26'),
];

test('following: keeps rows with any followed credited artist, a co-credit included', () => {
    const followed = new Set([FOLLOWED]);
    const buckets = freshBuckets(
        FOLLOW_FEED,
        { followed, scope: 'following', sort: 'newest', type: 'all' },
        NOW,
    );
    assert.deepEqual(names(flat(buckets)), ['Solo', 'Duet']);
    assert.deepEqual(
        names(
            freshShelf(
                FOLLOW_FEED,
                { followed, scope: 'following', sort: 'artist', type: 'all' },
                NOW,
            ),
        ),
        ['Duet', 'Solo'],
    );
});

test('following without follows (absent, older or empty) reads as mine, on the shelf as on the page', () => {
    for (const followed of [undefined, new Set<string>()]) {
        assert.equal(freshScopeInEffect(FOLLOW_FEED, 'following', followed), 'mine');
        assert.deepEqual(
            freshBuckets(
                FOLLOW_FEED,
                { followed, scope: 'following', sort: 'newest', type: 'all' },
                NOW,
            ),
            freshBuckets(
                FOLLOW_FEED,
                { followed, scope: 'mine', sort: 'newest', type: 'all' },
                NOW,
            ),
        );
        assert.deepEqual(
            freshShelf(
                FOLLOW_FEED,
                { followed, scope: 'following', sort: 'newest', type: 'all' },
                NOW,
            ),
            freshShelf(FOLLOW_FEED, { followed, scope: 'mine', sort: 'newest', type: 'all' }, NOW),
        );
    }
    assert.equal(freshScopeInEffect(FOLLOW_FEED, 'following', new Set([FOLLOWED])), 'following');
    // The other scopes do not care about follows.
    assert.equal(freshScopeInEffect(FOLLOW_FEED, 'all', undefined), 'all');
});

test('following: the shelf reason and the chip label are the contract copy', () => {
    assert.deepEqual(FRESH_SCOPE_WORDS.following, {
        label: 'Artists you follow',
        reason: 'New from artists you follow',
    });
    assert.equal(freshShelfReason('following', 30), 'New from artists you follow');
    assert.equal(
        freshShelfReason('following', 7, 'album'),
        'New from artists you follow in the last 7 days · Albums',
    );
});

// Fix round 1 (M2): a stored "Artists you follow" never shows another scope's rows first.
test('following while the follows read is in flight stays following and lists nothing yet', () => {
    const none = new Set<string>();
    assert.equal(freshScopeInEffect(FOLLOW_FEED, 'following', none, true), 'following');
    assert.equal(freshScopeInEffect(FOLLOW_FEED, 'following', undefined, true), 'following');
    assert.deepEqual(
        freshBuckets(
            FOLLOW_FEED,
            {
                followed: none,
                followsPending: true,
                scope: 'following',
                sort: 'newest',
                type: 'all',
            },
            NOW,
        ),
        [],
    );
    assert.deepEqual(
        freshShelf(
            FOLLOW_FEED,
            {
                followed: none,
                followsPending: true,
                scope: 'following',
                sort: 'newest',
                type: 'all',
            },
            NOW,
        ),
        [],
    );
    // Decided (read answered, older or failed): the fallback to mine.
    assert.equal(freshScopeInEffect(FOLLOW_FEED, 'following', none, false), 'mine');
    // The other scopes do not wait for follows.
    assert.equal(freshScopeInEffect(FOLLOW_FEED, 'mine', none, true), 'mine');
});

test('the page and the shelf hold a stored following scope while follows load (grep-only)', () => {
    for (const path of [
        '../routes/lbbot-fresh-route.tsx',
        '../../discover/components/fresh-row.tsx',
    ]) {
        const src = read(path);
        assert.match(src, /followsReadPending\(follows\)/, path);
        assert.match(
            src,
            /freshScopeInEffect\(data\?\.releases, storedScope, followed, followsPending\)/,
            path,
        );
        assert.match(src, /\{ followed, followsPending, scope, sort, type \}/, path);
    }
});
