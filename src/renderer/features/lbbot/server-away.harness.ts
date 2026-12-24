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

test('a connected server that is too old or refuses is not called unreachable', () => {
    const at = (lbRefused: boolean, lbTooOld: boolean, connected = true) =>
        serverAway({ connected, lbRefused, lbStatus: null, lbTooOld });
    assert.equal(at(false, false), 'unreachable');
    assert.equal(at(false, true), 'tooOld');
    assert.equal(at(true, false), 'refused');
    // The order Settings has.
    assert.equal(at(true, true), 'tooOld');
    // The connection is gone: its flags say nothing of now.
    assert.equal(at(true, true, false), 'unreachable');
});

test('the pages and Settings say the same thing of the same state', () => {
    const settings = (over: object) =>
        capabilityLines({
            clap: undefined,
            libraryTools: false,
            libraryToolsRefused: false,
            speakers: 0,
            stations: 'pending',
            ...over,
        })[0].text.toLowerCase();
    assert.match(settings({ libraryToolsTooOld: true }), /needs an update for signed-in users/);
    assert.match(words.tooOld, /needs an update for signed-in users$/);
    assert.match(settings({ libraryToolsRefused: true }), /refused this device/);
    assert.match(words.refused, /refused this device$/);
});

// Walk, 2026-12-24: a server set up without library tools was called unreachable.
test('a connected server without library tools is not called unreachable', () => {
    const at = (lbStatus: null | { available: boolean; routes: string[] }, connected = true) =>
        serverAway({ connected, lbRefused: false, lbStatus, lbTooOld: false });
    assert.equal(at({ available: false, routes: [] }), 'none');
    assert.equal(at({ available: false, routes: ['GET /lb/status'] }), 'unreachable', 'down');
    assert.equal(
        at({ available: false, routes: [] }, false),
        'unreachable',
        'the connection is gone',
    );
    assert.equal(at(null), 'unreachable', 'no answer yet');
    assert.match(words.none, /not set up on your Worbus Server$/);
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
        /available \? 'This Worbus Server cannot follow artists yet\.' : `\$\{away\}\.`/,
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
        'browse/components/feed-grid.tsx',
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
    for (const feed of feeds) assert.match(feed, /away: !available/);
});
