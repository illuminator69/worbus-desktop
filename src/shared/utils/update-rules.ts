import type { UpdateCheckAnswer, UpdateInstallKind, UpdateProgress } from '../types/updates.ts';

// Update popups (I-086). Pure rules, no Electron import, so the harness runs them under plain node.
// The fork is the only feed: upstream's releases would replace this app with upstream's build.

export const FORK_OWNER = 'illuminator69';
export const FORK_REPO = 'worbus-desktop';
export const LATEST_URL =
    'https://api.github.com/repos/illuminator69/worbus-desktop/releases/latest';
export const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

const VERSION = /^v?(\d+)\.(\d+)\.(\d+)$/;

export function assetSizeFor(
    assets: Array<{ name: string; size: number }>,
    platform: NodeJS.Platform,
    arch: string,
): null | number {
    const match =
        platform === 'linux'
            ? assets.find((a) => a.name.endsWith('.AppImage'))
            : platform === 'win32'
              ? assets.find((a) => a.name.endsWith('.exe') && a.name.includes(arch))
              : undefined;
    return match ? match.size : null;
}

export function installKindOf(env: {
    appImage?: string;
    hasUninstaller: boolean;
    isPackaged: boolean;
    platform: NodeJS.Platform;
}): UpdateInstallKind {
    if (!env.isPackaged) return 'page';
    if (env.platform === 'linux' && env.appImage) return 'self';
    if (env.platform === 'win32' && env.hasUninstaller) return 'self';
    return 'page';
}

export function isNewer(latest: string, current: string): boolean {
    const a = parseVersion(latest);
    const b = parseVersion(current);
    if (!a || !b) return false;
    for (let i = 0; i < 3; i++) {
        if (a[i] !== b[i]) return a[i] > b[i];
    }
    return false;
}

/** `v1.2.3` or `1.2.3`; anything else (a `-rc1`, two parts, spaces) is null and never offered. */
export function parseVersion(tag: string): [number, number, number] | null {
    const m = VERSION.exec(tag);
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
    typeof v === 'object' && v !== null && !Array.isArray(v);

const assetsOf = (v: unknown): Array<{ name: string; size: number }> =>
    Array.isArray(v)
        ? v.filter(
              (a): a is { name: string; size: number } =>
                  isRecord(a) && typeof a.name === 'string' && typeof a.size === 'number',
          )
        : [];

/**
 * electron-updater's cache record (`pending/update-info.json`) names the downloaded file and its
 * sha512. A crash after "Ready" leaves it behind; only a record for exactly this release counts.
 */
export function cachedUpdateMatches(record: unknown, expectedSha512: string): boolean {
    return (
        isRecord(record) &&
        typeof record.fileName === 'string' &&
        record.fileName.length > 0 &&
        typeof record.sha512 === 'string' &&
        record.sha512 === expectedSha512
    );
}

/** GitHub's `releases/latest` answer, turned into what the popup may offer. */
export function checkAnswerOf(input: {
    arch: string;
    body: unknown;
    current: string;
    installKind: UpdateInstallKind;
    manual: boolean;
    platform: NodeJS.Platform;
    skipped: null | string;
    status: number;
}): UpdateCheckAnswer {
    const { body, current, status } = input;
    if (status === 403 || status === 429) {
        return { kind: 'failed', reason: 'GitHub rate limit, try later' };
    }
    if (status !== 200) return { kind: 'failed', reason: `GitHub answered ${status}` };
    if (!isRecord(body) || typeof body.tag_name !== 'string') {
        return { kind: 'failed', reason: 'Unreadable answer from GitHub' };
    }
    if (body.draft === true || body.prerelease === true) return { current, kind: 'none' };
    const tag = body.tag_name;
    if (!parseVersion(tag)) return { kind: 'failed', reason: `Unreadable version ${tag}` };
    if (!isNewer(tag, current)) return { current, kind: 'none' };
    const version = tag.replace(/^v/, '');
    if (!input.manual && input.skipped === version) return { current, kind: 'none' };
    return {
        kind: 'available',
        offer: {
            current,
            installKind: input.installKind,
            notes: typeof body.body === 'string' ? body.body : '',
            pageUrl: typeof body.html_url === 'string' ? body.html_url : '',
            sizeBytes: assetSizeFor(assetsOf(body.assets), input.platform, input.arch),
            version,
        },
    };
}

export function dueForCheck(lastCheckMs: null | number, nowMs: number): boolean {
    return lastCheckMs === null || nowMs - lastCheckMs >= CHECK_INTERVAL_MS;
}

/** The sha512 electron-updater will expect for this copy: the AppImage, or this arch's installer. */
export function expectedSha512Of(
    files: Array<{ sha512: string; url: string }>,
    platform: NodeJS.Platform,
    arch: string,
): null | string {
    const match =
        platform === 'linux'
            ? files.find((f) => f.url.endsWith('.AppImage'))
            : platform === 'win32'
              ? (files.find((f) => f.url.endsWith('.exe') && f.url.includes(arch)) ??
                files.find((f) => f.url.endsWith('.exe')))
              : undefined;
    return match ? match.sha512 : null;
}

export function settingsStatusLine(
    answer: null | UpdateCheckAnswer,
    progress: UpdateProgress,
): string {
    if (progress.kind === 'ready') return `${progress.version} downloaded, installs when you quit`;
    if (progress.kind === 'downloading') {
        return `Downloading ${progress.version}… ${progress.percent}%`;
    }
    if (answer?.kind === 'none') return `Up to date (${answer.current})`;
    if (answer?.kind === 'failed') return `Couldn't check: ${answer.reason}`;
    return '';
}

/**
 * Where electron-updater keeps a downloaded update (copied from electron-updater 6.8.9:
 * AppAdapter.js getAppCacheDir, AppUpdater.js getOrCreateDownloadHelper, DownloadedUpdateHelper.js
 * cacheDirForPendingUpdate). The dir name comes from app-update.yml; without it, null.
 */
export function updaterPendingDirOf(
    appUpdateYml: string,
    platform: NodeJS.Platform,
    env: { LOCALAPPDATA?: string; XDG_CACHE_HOME?: string },
    homedir: string,
): null | string {
    const name = /^updaterCacheDirName:\s*['"]?([^'"\r\n]+?)['"]?\s*$/m.exec(appUpdateYml)?.[1];
    if (!name) return null;
    const base =
        platform === 'win32'
            ? env.LOCALAPPDATA || `${homedir}/AppData/Local`
            : platform === 'darwin'
              ? `${homedir}/Library/Caches`
              : env.XDG_CACHE_HOME || `${homedir}/.cache`;
    return `${base}/${name}/pending`;
}

/** How long a download may go without progress before it counts as stalled and is cancelled. */
export const DOWNLOAD_STALL_MS = 60_000;

/**
 * Whether Download may start for `version`: one download at a time, and not again for a version
 * already downloaded. An older ready version does not block a newer one (it replaces it).
 */
export function downloadAllowed(version: string, progress: UpdateProgress): boolean {
    if (progress.kind === 'downloading') return false;
    return !(progress.kind === 'ready' && progress.version === version);
}

/**
 * Calls onStall once when poke() has not been called for `ms`. stop() ends the watch for good.
 * electron-updater's own stall timer never starts under Electron's net.request (D5 walk).
 */
export function stallWatch(
    ms: number,
    onStall: () => void,
): { poke: () => void; stop: () => void } {
    let stopped = false;
    let timer: null | ReturnType<typeof setTimeout> = null;
    const arm = () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
            stopped = true;
            onStall();
        }, ms);
    };
    arm();
    return {
        poke: () => {
            if (!stopped) arm();
        },
        stop: () => {
            stopped = true;
            if (timer) clearTimeout(timer);
        },
    };
}
