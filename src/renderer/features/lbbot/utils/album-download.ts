/**
 * B-084: the album source picker's "more files than the album" line and its
 * "Download all" action, the confirmation after it, and the status line's "left out".
 *
 * Pure, so `album-download.harness.ts` can run it. Every sentence is a field of an
 * lb-bot answer (`extraFiles` on a source row, the `allFiles` echo on the download
 * answer, `leftOut` on the fill) and nothing is computed from `files` or `fileCount`
 * except M, the button's label. The wire is `contract-b084.md`.
 */

const files = (n: number): string => `${n} ${n === 1 ? 'file' : 'files'}`;

/**
 * What a source row adds. Nothing when `extraFiles` is absent (the tracklist is
 * unknown, or this is a gap-fill row, which carries none) or 0; otherwise the quiet
 * line and the label of the second action ("Download all M files", M = `fileCount`).
 */
export const extraFilesView = (source: {
    extraFiles?: number;
    fileCount: number;
}): null | { action: string; line: string } => {
    const extra = source.extraFiles;
    if (typeof extra !== 'number' || !Number.isFinite(extra) || extra <= 0) return null;
    return {
        action: `Download all ${files(source.fileCount)}`,
        line: `${extra} more ${extra === 1 ? 'file' : 'files'} in this folder`,
    };
};

export type AllFilesConfirmation =
    | { kind: 'all'; text: string }
    | { kind: 'existing'; text: '' }
    | { kind: 'plain'; text: '' }
    | { kind: 'tracksOnly'; text: string };

/**
 * What to say after a download POST. A fill already running (`existing`) keeps the
 * client's own wording, whatever was asked. Otherwise, if all files were asked for,
 * the ECHO decides: `true` is the confirmation saying all files; false or absent
 * (an older hub drops the key) says plainly that only the album's tracks were
 * asked for, never "all files".
 */
export const allFilesConfirmation = (input: {
    asked: boolean;
    echo: boolean | undefined;
    existing: boolean;
    fileCount: number;
    peer: string;
}): AllFilesConfirmation => {
    if (input.existing) return { kind: 'existing', text: '' };
    if (!input.asked) return { kind: 'plain', text: '' };
    if (input.echo === true) {
        return {
            kind: 'all',
            text: `Asked @${input.peer} for all ${files(input.fileCount)} in the folder`,
        };
    }
    return {
        kind: 'tracksOnly',
        text: "lb-bot is downloading the album's tracks only — it did not take “all files” (the hub may be older)",
    };
};

/** The status line's addition: audio files of the current source's folder that were not asked for. */
export const leftOutText = (leftOut: number | undefined): string =>
    typeof leftOut === 'number' && leftOut > 0
        ? `${leftOut} other ${leftOut === 1 ? 'file' : 'files'} in the folder ${leftOut === 1 ? 'was' : 'were'} left out`
        : '';

/**
 * B-650 (contract C-9): the per-fill values a status may leave out, and the row keeps. `leftOut` /
 * `allFiles` (B-084), and the refusal's three (`refusal`, `forceable`, `overruleNames`).
 */
export interface FillExtras {
    allFiles?: boolean;
    forceable?: boolean;
    leftOut?: number;
    overruleNames?: boolean;
    refusal?: string;
}

/** What each kept value reads as once it is stale (another source, or a new fill). */
const STALE: Required<FillExtras> = {
    allFiles: false,
    forceable: false,
    leftOut: 0,
    overruleNames: false,
    refusal: '',
};

const EXTRA_KEYS = Object.keys(STALE) as (keyof FillExtras)[];

/**
 * Which of a fill's kept values (`FillExtras`) to write onto its ledger row for a status (a poll,
 * a hub `fill` frame, `/lb/fills`). A key the status CARRIES sets the value, 0, false and "" included.
 * A key it does not carry is not 0, false or "" - an older hub rebuilds the frame without it - so
 * the stored value stays, with two exceptions where it would be a stale claim: the status is a NEW
 * fill of the release (`sameFill: false`, a reopened row), or it names a different source than the
 * one the stored values were read for (a switch: lb-bot recomputes them for the new source). An
 * empty source (not queued yet) says nothing about a switch. An old lb-bot carries no key ever, so
 * nothing is written and nothing is shown. Returns only the keys to write.
 */
export const nextFillExtras = (
    stored: FillExtras & { source?: string },
    status: FillExtras & { source: string },
    options: { sameFill: boolean },
): FillExtras => {
    const switched = !!status.source && !!stored.source && status.source !== stored.source;
    const stale = !options.sameFill || switched;
    const out: Record<string, boolean | number | string> = {};
    for (const key of EXTRA_KEYS) {
        if (status[key] !== undefined) out[key] = status[key];
        else if (stale) out[key] = STALE[key];
    }
    return out as FillExtras;
};

/**
 * A status as the open modal's single-item read keeps it (`applyFillStatus`): each kept value is the
 * one `nextFillExtras` writes, else the one the row already knew; a value neither has stays absent.
 */
export const statusWithKept = <S extends FillExtras>(
    status: S,
    known: FillExtras,
    carried: FillExtras,
): S => {
    const out = { ...status } as Record<string, unknown>;
    for (const key of EXTRA_KEYS) {
        const value = carried[key] ?? known[key];
        if (value !== undefined) out[key] = value;
    }
    return out as S;
};

/**
 * B-650 (contract C-8): "Download it anyway", the same words in all three clients. The action
 * replaces a flagged picker row's ordinary download action and sits on the failure card; both go
 * through the one confirmation.
 */
export const DOWNLOAD_ANYWAY = {
    action: 'Download it anyway…',
    body: "These files' names say they are other versions of the album's tracks. They will be filed in this album under their own titles, and the album's own tracks will still count as missing.",
    cancel: 'Cancel',
    confirm: 'Download anyway',
    title: 'Download it anyway?',
} as const;

/** Said where a fill says what was asked, when its current source is filed under its own titles. */
export const FILED_OWN_TITLES = 'Filed under their own titles.';

export type DownloadAnywayAnswer =
    | { kind: 'existing'; text: string }
    | { kind: 'forced'; text: '' }
    | { kind: 'notTaken'; text: string }
    | { kind: 'refused'; text: string };

/**
 * What to say after a "download it anyway" POST (C-8). A refusal is lb-bot's own sentence as sent
 * (a 409 `force_stale` included). An answer with no `overruleNames` echo (an older lb-bot, or a hub
 * that dropped the key) says the request was not taken, and nothing about how files are filed. A
 * fill already running unforced (`existing`, echo false) says it was not changed.
 */
export const downloadAnywayAnswer = (input: {
    code?: string;
    echo: boolean | undefined;
    error: string;
    existing: boolean;
    ok: boolean;
}): DownloadAnywayAnswer => {
    if (!input.ok) return { kind: 'refused', text: input.error };
    const notTaken = {
        kind: 'notTaken',
        text: 'This server did not take the request to download it anyway.',
    } as const;
    if (input.echo === undefined) return notTaken;
    if (input.existing) {
        return {
            kind: 'existing',
            text: input.echo
                ? 'Already downloading this album'
                : 'This album is already downloading. That download was not changed.',
        };
    }
    // A new fill that says it was not forced: the request was not taken either.
    return input.echo ? { kind: 'forced', text: '' } : notTaken;
};
