import type { BrowserWindow } from 'electron';

import { app, ipcMain, net } from 'electron';
import { autoUpdater, CancellationToken } from 'electron-updater';
import { existsSync, promises as fsp } from 'fs';
import { homedir } from 'os';
import { dirname, join } from 'path';

import { store } from '../settings';

import { disableAutoUpdates } from '/@/main/env';
import log, { autoUpdaterLogInterface } from '/@/main/logger';
import {
    UpdateCheckAnswer,
    UpdateInstallKind,
    UpdateOffer,
    UpdateProgress,
} from '/@/shared/types/updates';
import {
    cachedUpdateMatches,
    checkAnswerOf,
    DOWNLOAD_STALL_MS,
    dueForCheck,
    expectedSha512Of,
    FORK_OWNER,
    FORK_REPO,
    installKindOf,
    LATEST_URL,
    stallWatch,
    updaterPendingDirOf,
} from '/@/shared/utils/update-rules';

/**
 * Update popups (I-086). The main process owns the check, the 24 h schedule and the download; the
 * renderer only shows the popup and the Settings section. Nothing installs unasked: the user
 * presses Download, and electron-updater installs the downloaded file when Worbus quits.
 *
 * The only feed is the fork's (FORK_OWNER/FORK_REPO), never upstream's, whose build would replace
 * this app. A test package built with MAIN_VITE_UPDATE_FEED reads a stand-in instead (D5 walks).
 */

const FEED = import.meta.env.MAIN_VITE_UPDATE_FEED || '';
const API_URL = FEED ? `${FEED}/repos/${FORK_OWNER}/${FORK_REPO}/releases/latest` : LATEST_URL;
const CHECK_TIMEOUT_MS = 15_000;
const SCHEDULE_TICK_MS = 60 * 60 * 1000;
const DOWNLOAD_FAILED = "Couldn't download this update";

let started = false;
let getWindow: () => BrowserWindow | null = () => null;
let inFlight: null | Promise<UpdateCheckAnswer> = null;
let lastOffer: null | UpdateOffer = null;
// Later: this session does not show that offer again (a reopened window, a reload); the next
// automatic check that finds it shows it again.
let laterVersion: null | string = null;
let progress: UpdateProgress = { kind: 'idle' };
let updaterReady = false;
let watch: null | ReturnType<typeof stallWatch> = null;

// The offer a new page should pop up: not one the user put off with Later, unless its download is
// under way or ready (then the page should say so).
const shownOffer = (): null | UpdateOffer =>
    lastOffer && (lastOffer.version !== laterVersion || progress.kind !== 'idle')
        ? lastOffer
        : null;

const popupsOn = (): boolean => !disableAutoUpdates() && store.get('update_popups', true) !== false;

const installKind = (): UpdateInstallKind =>
    installKindOf({
        appImage: process.env.APPIMAGE,
        hasUninstaller: existsSync(join(dirname(process.execPath), 'Uninstall Worbus.exe')),
        isPackaged: app.isPackaged,
        platform: process.platform,
    });

const send = (channel: string, payload: unknown) => {
    const win = getWindow();
    if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
};

const setProgress = (next: UpdateProgress) => {
    progress = next;
    send('update-progress', next);
};

export function checkForUpdate(manual: boolean): Promise<UpdateCheckAnswer> {
    if (!manual && !popupsOn()) return Promise.resolve({ kind: 'off' });
    if (!inFlight) {
        inFlight = fetchAnswer(manual).finally(() => {
            inFlight = null;
        });
    }
    return inFlight;
}

/** Download only on the user's press, and only on a copy that can replace itself. */
export async function downloadUpdate(): Promise<void> {
    const offer = lastOffer;
    if (!offer || offer.installKind !== 'self') return;
    if (progress.kind === 'downloading' || progress.kind === 'ready') return;
    prepareUpdater();
    setProgress({ kind: 'downloading', percent: 0, version: offer.version });
    const token = new CancellationToken();
    watch?.stop();
    watch = stallWatch(DOWNLOAD_STALL_MS, () => {
        log.warn('Update download stalled', {
            seconds: DOWNLOAD_STALL_MS / 1000,
            version: offer.version,
        });
        token.cancel();
        setProgress({ kind: 'failed', reason: DOWNLOAD_FAILED, version: offer.version });
    });
    try {
        const result = await autoUpdater.checkForUpdates();
        if (!result || result.updateInfo.version !== offer.version) {
            log.warn('Updater feed disagrees with the release', {
                feed: result?.updateInfo.version ?? null,
                offered: offer.version,
            });
            setProgress({ kind: 'failed', reason: DOWNLOAD_FAILED, version: offer.version });
            return;
        }
        if (token.cancelled) return;
        await autoUpdater.downloadUpdate(token);
    } catch (error) {
        log.error('Update download failed', { message: (error as Error)?.message });
        setProgress({ kind: 'failed', reason: DOWNLOAD_FAILED, version: offer.version });
    } finally {
        watch?.stop();
    }
}

/** Called from createWindow; createWindow runs again on tray reopen, so only the first call schedules. */
export function startUpdateChecks(windowGetter: () => BrowserWindow | null): void {
    getWindow = windowGetter;
    const win = windowGetter();
    win?.webContents.once('did-finish-load', () => {
        if (!started) {
            started = true;
            void automaticCheck();
            setInterval(() => void automaticCheck(), SCHEDULE_TICK_MS);
            return;
        }
        send('update-progress', progress);
        const offer = shownOffer();
        if (offer) send('update-offer', offer);
    });
}

async function automaticCheck(): Promise<void> {
    const last = store.get('update_last_check_ms', null) as null | number;
    if (!dueForCheck(last, Date.now())) return;
    const answer = await checkForUpdate(false);
    if (answer.kind === 'off') return;
    store.set('update_last_check_ms', Date.now());
    log.info('Update check', {
        kind: answer.kind,
        reason: answer.kind === 'failed' ? answer.reason : undefined,
        version: answer.kind === 'available' ? answer.offer.version : undefined,
    });
    if (answer.kind !== 'available') return;
    lastOffer = answer.offer;
    laterVersion = null;
    await rearmCachedDownload(answer.offer);
    send('update-offer', answer.offer);
}

async function fetchAnswer(manual: boolean): Promise<UpdateCheckAnswer> {
    const current = app.getVersion();
    try {
        const response = await net.fetch(API_URL, {
            headers: { Accept: 'application/vnd.github+json' },
            signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
        });
        const text = await response.text();
        let body: unknown = null;
        try {
            body = JSON.parse(text);
        } catch {
            body = null;
        }
        return checkAnswerOf({
            arch: process.arch,
            body,
            current,
            installKind: installKind(),
            manual,
            platform: process.platform,
            skipped: (store.get('update_skipped_version', null) as null | string) ?? null,
            status: response.status,
        });
    } catch (error) {
        const reason =
            error instanceof Error && error.name === 'TimeoutError' ? 'no answer' : 'no network';
        return { kind: 'failed', reason };
    }
}

function prepareUpdater(): void {
    if (updaterReady) return;
    updaterReady = true;
    autoUpdater.logger = autoUpdaterLogInterface;
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.autoRunAppAfterInstall = false;
    autoUpdater.allowPrerelease = false;
    autoUpdater.allowDowngrade = false;
    autoUpdater.setFeedURL(
        FEED
            ? { provider: 'generic', url: `${FEED}/files/` }
            : { owner: FORK_OWNER, provider: 'github', repo: FORK_REPO },
    );
    autoUpdater.on('download-progress', (info) => {
        if (progress.kind !== 'downloading') return;
        watch?.poke();
        const percent = Math.floor(info.percent);
        if (percent !== progress.percent) {
            setProgress({ kind: 'downloading', percent, version: progress.version });
        }
    });
    autoUpdater.on('update-downloaded', (info) => {
        log.info('Update downloaded', { version: info.version });
        setProgress({ kind: 'ready', version: info.version });
    });
    autoUpdater.on('error', (error) => {
        log.error('Updater error', { message: error?.message });
        if (progress.kind === 'downloading') {
            setProgress({ kind: 'failed', reason: DOWNLOAD_FAILED, version: progress.version });
        }
    });
}

/**
 * After a crash or power-off following "Ready", the downloaded file is still in electron-updater's
 * cache, but its install-on-quit handler is gone. Re-arm it only when the cached file is exactly
 * this release's; never start a download nobody asked for.
 */
async function rearmCachedDownload(offer: UpdateOffer): Promise<void> {
    if (offer.installKind !== 'self') return;
    try {
        const yml = await fsp.readFile(join(process.resourcesPath, 'app-update.yml'), 'utf8');
        const pending = updaterPendingDirOf(
            yml,
            process.platform,
            { LOCALAPPDATA: process.env.LOCALAPPDATA, XDG_CACHE_HOME: process.env.XDG_CACHE_HOME },
            homedir(),
        );
        if (!pending) return;
        const record: unknown = JSON.parse(
            await fsp.readFile(join(pending, 'update-info.json'), 'utf8'),
        );
        prepareUpdater();
        const result = await autoUpdater.checkForUpdates();
        if (!result || result.updateInfo.version !== offer.version) return;
        const expected = expectedSha512Of(result.updateInfo.files, process.platform, process.arch);
        if (!expected || !cachedUpdateMatches(record, expected)) return;
        const fileName = (record as { fileName: string }).fileName;
        if (!existsSync(join(pending, fileName))) return;
        setProgress({ kind: 'downloading', percent: 100, version: offer.version });
        await autoUpdater.downloadUpdate();
    } catch {
        // No cache record, or an unreadable one: the popup offers Download as usual.
    }
}

ipcMain.handle('update-check', async (_event, manual: boolean) => {
    const answer = await checkForUpdate(manual === true);
    if (answer.kind === 'available') lastOffer = answer.offer;
    return answer;
});

ipcMain.handle('update-download', () => downloadUpdate());

ipcMain.handle('update-skip', (_event, version: string) => {
    if (typeof version !== 'string') return;
    store.set('update_skipped_version', version);
    if (lastOffer?.version === version) lastOffer = null;
});

ipcMain.handle('update-progress-get', () => progress);

ipcMain.handle('update-offer-get', () => shownOffer());

ipcMain.handle('update-later', (_event, version: string) => {
    if (typeof version === 'string') laterVersion = version;
});

ipcMain.handle('update-auto-get', () => popupsOn());

ipcMain.handle('update-auto-set', (_event, on: boolean) => {
    store.set('update_popups', on === true);
});
