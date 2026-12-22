import assert from 'node:assert/strict';
import test, { mock } from 'node:test';

import type { UpdateCheckAnswer, UpdateProgress } from '../types/updates.ts';

import {
    assetSizeFor,
    cachedUpdateMatches,
    checkAnswerOf,
    downloadAllowed,
    dueForCheck,
    expectedSha512Of,
    installKindOf,
    isNewer,
    parseVersion,
    settingsStatusLine,
    stallWatch,
    updaterPendingDirOf,
} from './update-rules.ts';

/**
 * Update popups (I-086), desktop D1:  node --test src/shared/utils/update-rules.harness.ts
 *
 * What the popup is allowed to offer: only a published release on the fork whose version is
 * numerically newer, never one the user skipped (unless they asked with Check now), and a
 * Download button only on a copy that can replace itself (the AppImage, the NSIS-installed copy).
 */

const HOUR = 60 * 60 * 1000;

const release = (over: Record<string, unknown> = {}) => ({
    assets: [
        { name: 'Worbus-linux-x86_64.AppImage', size: 120_000_000 },
        { name: 'Worbus-0.9.1-win-x64.exe', size: 100 },
        { name: 'Worbus-0.9.1-win-arm64.exe', size: 101 },
    ],
    body: 'Line one\nLine two',
    draft: false,
    html_url: 'https://github.com/illuminator69/worbus-desktop/releases/tag/v0.9.1',
    prerelease: false,
    tag_name: 'v0.9.1',
    ...over,
});

const ask = (over: Partial<Parameters<typeof checkAnswerOf>[0]> = {}): UpdateCheckAnswer =>
    checkAnswerOf({
        arch: 'x64',
        body: release(),
        current: '0.9.0',
        installKind: 'self',
        manual: false,
        platform: 'linux',
        skipped: null,
        status: 200,
        ...over,
    });

test('isNewer_compares_numerically', () => {
    assert.equal(isNewer('v0.10.0', '0.9.0'), true);
    assert.equal(isNewer('0.9.0', 'v0.9.0'), false);
    assert.equal(isNewer('0.9.1-rc1', '0.9.0'), false);
    assert.equal(isNewer('1.0.0', '0.99.99'), true);
    assert.equal(isNewer('0.9.0', '0.10.0'), false);
});

test('parseVersion_rejects_suffixes_and_junk', () => {
    assert.deepEqual(parseVersion('v0.10.2'), [0, 10, 2]);
    for (const bad of ['0.9.1-rc1', 'abc', '', '1.2', '1.2.3.4', 'v', ' 1.2.3']) {
        assert.equal(parseVersion(bad), null, bad);
    }
});

test('answer_for_each_status', () => {
    const ok = ask();
    assert.equal(ok.kind, 'available');
    for (const status of [403, 429]) {
        assert.deepEqual(ask({ status }), {
            kind: 'failed',
            reason: 'GitHub rate limit, try later',
        });
    }
    assert.deepEqual(ask({ status: 500 }), { kind: 'failed', reason: 'GitHub answered 500' });
    for (const body of [[], {}, null, 'text']) {
        assert.deepEqual(
            ask({ body }),
            { kind: 'failed', reason: 'Unreadable answer from GitHub' },
            String(body),
        );
    }
});

test('available_offer_carries_what_the_popup_shows', () => {
    const answer = ask();
    assert.equal(answer.kind, 'available');
    if (answer.kind !== 'available') return;
    assert.deepEqual(answer.offer, {
        current: '0.9.0',
        installKind: 'self',
        notes: 'Line one\nLine two',
        pageUrl: 'https://github.com/illuminator69/worbus-desktop/releases/tag/v0.9.1',
        sizeBytes: 120_000_000,
        version: '0.9.1',
    });
});

test('draft_or_prerelease_is_never_offered', () => {
    assert.deepEqual(ask({ body: release({ draft: true }) }), { current: '0.9.0', kind: 'none' });
    assert.deepEqual(ask({ body: release({ prerelease: true }) }), {
        current: '0.9.0',
        kind: 'none',
    });
    assert.deepEqual(ask({ body: release({ prerelease: true }), manual: true }), {
        current: '0.9.0',
        kind: 'none',
    });
});

test('unparseable_tag_fails_and_older_is_none', () => {
    assert.deepEqual(ask({ body: release({ tag_name: 'v0.9.91-rc1' }) }), {
        kind: 'failed',
        reason: 'Unreadable version v0.9.91-rc1',
    });
    assert.deepEqual(ask({ body: release({ tag_name: 'v0.9.0' }) }), {
        current: '0.9.0',
        kind: 'none',
    });
    assert.deepEqual(ask({ body: release({ tag_name: 'v0.8.9' }) }), {
        current: '0.9.0',
        kind: 'none',
    });
});

test('skip_holds_for_automatic_not_manual', () => {
    assert.deepEqual(ask({ skipped: '0.9.1' }), { current: '0.9.0', kind: 'none' });
    assert.equal(ask({ manual: true, skipped: '0.9.1' }).kind, 'available');
    assert.equal(
        ask({ body: release({ tag_name: 'v0.9.2' }), skipped: '0.9.1' }).kind,
        'available',
    );
});

test('install_kind_by_copy', () => {
    const base = { hasUninstaller: false, isPackaged: true };
    assert.equal(
        installKindOf({ ...base, appImage: '/x/Worbus.AppImage', platform: 'linux' }),
        'self',
    );
    assert.equal(installKindOf({ ...base, platform: 'linux' }), 'page');
    assert.equal(installKindOf({ ...base, hasUninstaller: true, platform: 'win32' }), 'self');
    assert.equal(installKindOf({ ...base, platform: 'win32' }), 'page');
    assert.equal(installKindOf({ ...base, hasUninstaller: true, platform: 'darwin' }), 'page');
    assert.equal(
        installKindOf({
            appImage: '/x/Worbus.AppImage',
            hasUninstaller: true,
            isPackaged: false,
            platform: 'linux',
        }),
        'page',
    );
});

test('asset_size_picks_this_arch', () => {
    const assets = release().assets;
    assert.equal(assetSizeFor(assets, 'win32', 'arm64'), 101);
    assert.equal(assetSizeFor(assets, 'win32', 'x64'), 100);
    assert.equal(assetSizeFor(assets, 'linux', 'x64'), 120_000_000);
    assert.equal(assetSizeFor(assets, 'darwin', 'arm64'), null);
    assert.equal(assetSizeFor([], 'linux', 'x64'), null);
});

test('due_after_24h', () => {
    const now = 1_000 * HOUR;
    assert.equal(dueForCheck(null, now), true);
    assert.equal(dueForCheck(now - 23 * HOUR, now), false);
    assert.equal(dueForCheck(now - 24 * HOUR, now), true);
});

test('status_lines', () => {
    const idle: UpdateProgress = { kind: 'idle' };
    assert.equal(
        settingsStatusLine(null, { kind: 'ready', version: '0.9.1' }),
        '0.9.1 downloaded, installs when you quit',
    );
    assert.equal(
        settingsStatusLine(null, { kind: 'downloading', percent: 42, version: '0.9.1' }),
        'Downloading 0.9.1… 42%',
    );
    assert.equal(
        settingsStatusLine({ current: '0.9.0', kind: 'none' }, idle),
        'Up to date (0.9.0)',
    );
    assert.equal(
        settingsStatusLine({ kind: 'failed', reason: 'GitHub answered 500' }, idle),
        "Couldn't check: GitHub answered 500",
    );
    assert.equal(settingsStatusLine(null, idle), '');
    assert.equal(settingsStatusLine({ kind: 'off' }, idle), '');
});

test('cached_record_must_match_sha512', () => {
    assert.equal(cachedUpdateMatches({ fileName: 'x', sha512: 'a' }, 'a'), true);
    assert.equal(cachedUpdateMatches({ fileName: 'x', sha512: 'a' }, 'b'), false);
    for (const junk of [{}, null, 'junk', { sha512: 'a' }, { fileName: '', sha512: 'a' }]) {
        assert.equal(cachedUpdateMatches(junk, 'a'), false, JSON.stringify(junk));
    }
});

test('pending_dir_follows_electron_updater', () => {
    const yml =
        'owner: illuminator69\nrepo: worbus-desktop\nprovider: github\nupdaterCacheDirName: worbus-updater\n';
    assert.equal(
        updaterPendingDirOf(yml, 'linux', {}, '/home/u'),
        '/home/u/.cache/worbus-updater/pending',
    );
    assert.equal(
        updaterPendingDirOf(yml, 'linux', { XDG_CACHE_HOME: '/c' }, '/home/u'),
        '/c/worbus-updater/pending',
    );
    assert.equal(
        updaterPendingDirOf(
            yml,
            'win32',
            { LOCALAPPDATA: 'C:/Users/u/AppData/Local' },
            'C:/Users/u',
        ),
        'C:/Users/u/AppData/Local/worbus-updater/pending',
    );
    assert.equal(updaterPendingDirOf('provider: github\n', 'linux', {}, '/home/u'), null);
});

test('expected_sha512_is_this_copys_file', () => {
    const files = [
        { sha512: 'X64', url: 'Worbus-0.9.1-win-x64.exe' },
        { sha512: 'ARM', url: 'Worbus-0.9.1-win-arm64.exe' },
        { sha512: 'APP', url: 'Worbus-linux-x86_64.AppImage' },
    ];
    assert.equal(expectedSha512Of(files, 'win32', 'arm64'), 'ARM');
    assert.equal(expectedSha512Of(files, 'win32', 'x64'), 'X64');
    assert.equal(expectedSha512Of(files, 'linux', 'x64'), 'APP');
    assert.equal(expectedSha512Of([], 'linux', 'x64'), null);
    assert.equal(expectedSha512Of(files, 'darwin', 'arm64'), null);
});

// D5 walk: a body that stops arriving left the popup on "Downloading..." for good (5 minutes seen),
// because electron-updater's own 60 s timer hangs on a `socket` event Electron's net.request never
// emits. The main process cancels a download that has made no progress for this long.
test('stall_watch_fires_once_after_silence_and_is_reset_by_progress', () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
        let stalls = 0;
        const watch = stallWatch(60_000, () => stalls++);
        mock.timers.tick(59_000);
        watch.poke();
        mock.timers.tick(59_000);
        assert.equal(stalls, 0, 'progress inside the window keeps the download alive');
        mock.timers.tick(1_000);
        assert.equal(stalls, 1, '60 s with no progress is a stall');
        mock.timers.tick(120_000);
        assert.equal(stalls, 1, 'a stall is reported once');
    } finally {
        mock.timers.reset();
    }
});

test('stall_watch_stopped_never_fires', () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
        let stalls = 0;
        const watch = stallWatch(60_000, () => stalls++);
        watch.stop();
        watch.poke();
        mock.timers.tick(600_000);
        assert.equal(
            stalls,
            0,
            'a finished or failed download is not watched, and poke does not restart it',
        );
    } finally {
        mock.timers.reset();
    }
});

// Final review #3: a tray user with 0.9.91 ready who is offered 0.9.92 pressed Download and nothing happened.
test('download_allowed_unless_that_version_is_busy_or_another_is_downloading', () => {
    assert.equal(downloadAllowed('0.9.91', { kind: 'idle' }), true);
    assert.equal(
        downloadAllowed('0.9.91', { kind: 'failed', reason: 'x', version: '0.9.91' }),
        true,
    );
    assert.equal(downloadAllowed('0.9.92', { kind: 'ready', version: '0.9.91' }), true);
    assert.equal(downloadAllowed('0.9.91', { kind: 'ready', version: '0.9.91' }), false);
    assert.equal(
        downloadAllowed('0.9.92', { kind: 'downloading', percent: 3, version: '0.9.91' }),
        false,
        'one download at a time',
    );
});
