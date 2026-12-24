import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { useActiveFillsStore } from '../stores/active-fills.store.ts';
import { tileFill } from './tile-fill.ts';

/**
 * A download under way shows on every tile that offers Get, and Get cannot start a second one.
 *
 *     node --test src/renderer/features/lbbot/utils/tile-fill.harness.ts
 */

test('a running download is said with its own word and how far it is', () => {
    assert.deepEqual(tileFill({ percent: 40, settled: false, state: 'downloading' }, false), {
        failed: false,
        landed: false,
        percent: 40,
        running: true,
        word: 'Downloading',
    });
    // Started, and lb-bot has said nothing of it yet.
    assert.equal(tileFill({ settled: false }, false)?.word, 'Searching');
    assert.equal(tileFill({ settled: false, state: 'unknown' }, false)?.word, 'Searching');
});

test('a press is said before the server has taken it', () => {
    const asked = { failed: false, landed: false, percent: 0, running: true, word: 'Searching' };
    assert.deepEqual(tileFill(undefined, true), asked);
    const failed = { outcome: 'failed', percent: 60, settled: true, state: 'failed' } as const;
    assert.deepEqual(tileFill(failed, true), asked, 'over an earlier failure');
});

test('a finished one says only what is still true', () => {
    assert.equal(tileFill(undefined, false), null);
    // Walk, 2026-12-24: beside "Folk Songs is in your library" its tile offered Get again, until the
    // list was next read.
    const done = { finishedAt: 1000, outcome: 'done', settled: true, state: 'verified' } as const;
    assert.deepEqual(tileFill(done, false, 2000), {
        failed: false,
        landed: true,
        percent: 0,
        running: false,
        word: 'In your library',
    });
    assert.equal(tileFill(done, false, 1000 + 3_600_000), null, 'then the library says it');
    assert.equal(tileFill({ outcome: 'gaveUp', settled: true, state: 'downloading' }, false), null);
    const failed = tileFill({ outcome: 'failed', settled: true, state: 'failed' }, false);
    assert.deepEqual(failed, {
        failed: true,
        landed: false,
        percent: 0,
        running: false,
        word: 'Failed',
    });
    const review = { outcome: 'failed', settled: true, state: 'needs_match' } as const;
    assert.equal(tileFill(review, false)?.word, 'Needs review');
});

// Walk, 2026-12-24: an album being downloaded still offered Get, and a second press asked again.
test('Get takes a release once until it is answered', () => {
    const { ask, asked, settle, start } = useActiveFillsStore.getState().actions;
    assert.equal(ask('rg'), true);
    assert.equal(ask('rg'), false, 'pressed again, here or on another tile');
    assert.equal(ask('other'), true, 'another album is its own');
    asked('rg');
    assert.equal(ask('rg'), true, 'answered without a download: it may be asked again');
    start('rg', 'rel');
    asked('rg');
    assert.equal(ask('rg'), false, 'under way');
    settle('rg', { outcome: 'failed' });
    assert.equal(ask('rg'), true);
});

test('every tile that offers Get says its download', () => {
    const root = fileURLToPath(new URL('../../../../..', import.meta.url));
    const read = (file: string) => readFileSync(root + file, 'utf8');
    const files = execFileSync('git', ['ls-files', 'src/renderer/features'], {
        cwd: root,
        encoding: 'utf8',
    })
        .split('\n')
        .filter((file) => file.endsWith('.tsx'));
    const get = files.filter((file) => /<(AcquireButton|FreshAcquire)\b/.test(read(file)));
    assert.ok(get.length >= 8, 'the tiles were found');
    const quiet = get.filter(
        (file) =>
            !file.endsWith('/fresh-acquire.tsx') &&
            !/<OwnershipBadge[^>]*\brgid=|<FillBadge |useTileFill\(/.test(read(file)),
    );
    assert.deepEqual(quiet, []);
    // Walk, 2026-12-24: one that had landed said "In your library" in the dashed border of one that had
    // not. The tile takes it off by its release group.
    const dashed = get.filter((file) =>
        read(file)
            .split('<DiscoverTile')
            .slice(1)
            .some(
                (tile) =>
                    /<(AcquireButton|FreshAcquire)\b/.test(tile) &&
                    !/\brgid=\{(album|release|row|rgid)[^}]*\}\n\s+subtitle=/.test(tile),
            ),
    );
    assert.deepEqual(dashed, []);
    // Charts and Editors' picks drew it under the tile: on a cover it needs the cover's corner.
    const loose = get.filter((file) =>
        read(file)
            .split('<DiscoverTile')
            .slice(1)
            .some((tile) => /action=\{[^<]*<AcquireButton\b(?![^>]*className)/.test(tile)),
    );
    assert.deepEqual(loose, []);
});
