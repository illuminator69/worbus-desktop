import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * Update popups (I-086), final review:  node --test src/main/features/core/updates/updates-source.harness.ts
 *
 * Two facts about the main-process module that only its source can show (it needs Electron to run).
 */

const source = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
const code = source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');

// #1: electron-updater's `autoUpdater` getter picks DebUpdater when resources/package-type says `deb`,
// and CI builds the deb beside the AppImage from one shared linux-unpacked folder (a race). The
// updater is built from the install kind instead.
test('updater_is_built_by_install_kind_never_the_package_type_getter', () => {
    assert.doesNotMatch(
        code,
        /\bautoUpdater\b/,
        'the autoUpdater getter reads resources/package-type',
    );
    assert.match(code, /new AppImageUpdater\(/);
    assert.match(code, /new NsisUpdater\(/);
});

// #2: after a crash following Ready, install-on-quit must be re-armed at the next start, not only
// when the next automatic check falls due (up to 24 h later) or never (switch off).
test('cached_download_is_rearmed_at_every_start', () => {
    const start = code.slice(code.indexOf('export function startUpdateChecks'));
    const body = start.slice(0, start.indexOf('\n}\n'));
    assert.match(body, /rearmFromCache\(/, 'startUpdateChecks re-arms on the first page load');
    const auto = code.slice(code.indexOf('async function automaticCheck'));
    assert.doesNotMatch(
        auto.slice(0, auto.indexOf('\n}\n')),
        /rearm/i,
        'the automatic check no longer re-arms (it showed "Downloading 100%" every 24 h)',
    );
});
