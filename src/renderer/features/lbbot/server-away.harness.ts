import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { capabilityLines } from '../settings/components/server/server-status.ts';
import { serverAway } from './server-away.ts';

/**
 * "Can't reach your Worbus Server" is said only when it is true.
 *
 *     node --test src/renderer/features/lbbot/server-away.harness.ts
 */

const root = fileURLToPath(new URL('../../../..', import.meta.url));
const read = (file: string) => readFileSync(root + file, 'utf8');
const words = JSON.parse(read('src/i18n/locales/en.json')).naviConnect.serverAway;

const UP = { available: true, routes: ['GET /lb/status'] };
const DOWN = { ...UP, available: false };
const away = (over: Partial<Parameters<typeof serverAway>[0]> = {}) =>
    serverAway({
        authKnown: true,
        credential: true,
        enabled: true,
        lbRefused: false,
        lbStatus: DOWN,
        lbTooOld: false,
        link: 'connected',
        ...over,
    });

test('a connected server that is too old or refuses is not called unreachable', () => {
    assert.equal(away({ lbTooOld: true }), 'tooOld');
    assert.equal(away({ lbRefused: true }), 'refused');
    // The order Settings has.
    assert.equal(away({ lbRefused: true, lbTooOld: true }), 'tooOld');
    // The connection is gone: its flags say nothing of now.
    assert.equal(away({ lbRefused: true, lbTooOld: true, link: 'unreachable' }), 'unreachable');
    assert.equal(away({ link: 'refused' }), 'refused');
});

// Review, 2026-12-24: every normal start said for a moment that the server could not be reached.
test('a server is not away while the app is connecting to it', () => {
    assert.equal(away({ link: 'connecting' }), 'connecting');
    // Whether this device is signed in comes from the main process a moment later.
    const early = { authKnown: false, credential: false } as const;
    assert.equal(away({ ...early, link: 'notConfigured' }), 'connecting');
    assert.equal(away({ ...early, link: 'connecting' }), 'connecting');
    // Connected, and its first word on the library tools is awaited.
    assert.equal(away({ lbStatus: null }), 'connecting');
});

// Review, 2026-12-24.
test('a server that is switched off, not set up or signed out of is not called unreachable', () => {
    assert.equal(away({ enabled: false, link: 'off' }), 'off');
    assert.equal(away({ authKnown: false, enabled: false, link: 'off' }), 'off');
    assert.equal(away({ credential: false, link: 'notConfigured' }), 'off');
    // The app does not try without a sign-in.
    assert.equal(away({ credential: false, link: 'unreachable' }), 'off');
    assert.equal(away({ credential: false, link: 'connecting' }), 'off');
});

const settings = (over: object) =>
    capabilityLines({
        clap: undefined,
        libraryTools: false,
        libraryToolsRefused: false,
        speakers: 0,
        stations: 'pending',
        ...over,
    })[0].text.toLowerCase();

test('the pages and Settings say the same thing of the same state', () => {
    assert.match(settings({ libraryToolsTooOld: true }), /needs an update for signed-in users/);
    assert.match(words.tooOld, /needs an update for signed-in users$/);
    assert.match(settings({ libraryToolsRefused: true }), /refused this device/);
    assert.match(words.refused, /refused this device$/);
});

// Walk, 2026-12-24: a server set up without library tools was called unreachable.
test('a connected server whose library tools are missing or down is not called unreachable', () => {
    assert.equal(away({ lbStatus: { available: false, routes: [] } }), 'none');
    assert.equal(away({ lbStatus: DOWN }), 'down');
    assert.equal(
        away({ lbStatus: { available: false, routes: [] }, link: 'unreachable' }),
        'unreachable',
        'the connection is gone',
    );
    assert.match(settings({ libraryToolsDown: true }), /not answering/);
    assert.match(words.down, /library tools on your Worbus Server aren't answering$/);
    assert.match(settings({}), /not set up on this server/);
    assert.match(words.none, /not set up on your Worbus Server$/);
});

test('every reason has its words', () => {
    // `connecting` is no reason: a page shows its skeleton.
    assert.deepEqual(Object.keys(words).sort(), [
        'down',
        'none',
        'off',
        'refused',
        'tooOld',
        'unreachable',
    ]);
});

test('no page writes the sentence itself', () => {
    const files = execFileSync('git', ['ls-files', 'src/renderer/features'], {
        cwd: root,
        encoding: 'utf8',
    })
        .split('\n')
        .filter((file) => file.endsWith('.tsx'));
    const own = files.filter((file) => /Can('|&apos;)t reach your Worbus Server/.test(read(file)));
    assert.deepEqual(own, []);
});

// Walk, 2026-12-24: started with the server off, Following said the server could not follow artists.
test('Following says the server is away before it says what the server lacks', () => {
    assert.match(
        read('src/renderer/features/lbbot/routes/lbbot-follows-route.tsx'),
        /available\s+\? 'This Worbus Server cannot follow artists yet\.'\s+: away && `\$\{away\}\.`/,
    );
});

// Walk, 2026-12-24: with a download running, a stopped server raised the same error every five
// seconds, and it said to connect a server that is connected in Settings.
test('a_server_that_is_away_is_not_an_error_message_every_five_seconds', () => {
    assert.match(
        read('src/renderer/features/lbbot/hooks/use-lbbot.ts'),
        /this\.quiet = result\.status === 0 \|\| isLbRefusal\(result\.code\);/,
    );
    for (const client of ['lbbot', 'mood', 'station']) {
        assert.match(
            read(`src/main/features/core/${client}/index.ts`),
            /noServerWords\(\)/,
            client,
        );
    }
});

// Walk, 2026-12-24 (B-688): started with the server off, Discover, the Wishlist, Charts and Editors'
// picks said "Nothing ...", and Statistics and Library Matches were blank.
test('a page that has no answer says why the server is away', () => {
    const features = 'src/renderer/features/';
    for (const file of [
        'discover/routes/discover-route.tsx',
        'hub/components/role-gated-route.tsx',
        'lbbot/components/wishlist-list.tsx',
        'lbbot/routes/lbbot-downloads-route.tsx',
        'lbbot/routes/lbbot-follows-route.tsx',
        'lbbot/routes/lbbot-fresh-route.tsx',
    ]) {
        assert.match(read(features + file), /useServerAway\(\)/, file);
    }
    const feeds = ['charts', 'picks'].map((name) =>
        read(`${features}browse/routes/${name}-route.tsx`),
    );
    for (const feed of feeds) assert.match(feed, /away: !available,\s+connecting: away === null/);
});
