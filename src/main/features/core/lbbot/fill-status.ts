import type { LbBotFillState, LbBotFillStatus } from '../../../../shared/types/lbbot-types.ts';

import { toFailureKind } from '../../../../shared/utils/lbbot-failure-kind.ts';
import { fillRefusalFields } from '../../../../shared/utils/lbbot-fill-extras.ts';

/**
 * A fill status as lb-bot's `/lb/album/status`, each row of `/lb/fills` and the cancel answer
 * carry it, rebuilt for the renderer. Pure (`fill-status.harness.ts`); moved out of `index.ts` so
 * the rebuild can be tested where it happens (B-650).
 */

type Json = Record<string, unknown>;

const str = (value: unknown): string => (typeof value === 'string' ? value : '');
const num = (value: unknown): number => {
    const n = typeof value === 'string' ? Number(value) : (value as number);
    return Number.isFinite(n) ? n : 0;
};

// `toFailureKind` (shared/utils/lbbot-failure-kind.ts): every failure kind lb-bot actually emits;
// anything else is normalized away rather than passed through.
export const UNKNOWN_STATUS: LbBotFillStatus = {
    activeFiles: 0,
    album: '',
    allowMp3: false,
    artist: '',
    attempts: 0,
    bytesDone: 0,
    bytesTotal: 0,
    cancellable: false,
    done: 0,
    failed: 0,
    failureKind: '',
    groupId: '',
    mp3WouldHelp: false,
    percent: 0,
    quality: '',
    reason: '',
    releaseMbid: '',
    retryable: false,
    retryAt: 0,
    rgid: '',
    serverTime: 0,
    source: '',
    speedBps: 0,
    state: 'unknown',
    total: 0,
    updatedAt: 0,
    verifyGaveUp: false,
};

const FILL_STATES = new Set<LbBotFillState>([
    'cancelled',
    'downloading',
    'failed',
    'needs_match',
    'placed',
    'placing',
    'queued',
    'searching',
    'unknown',
    'verified',
]);

/** Normalize one status body — also the `fill` frame's album shape, which the
 *  renderer runs through the same rules (see `fillFrameToStatus`). */
export const toFillStatus = (data: Json | null): LbBotFillStatus => {
    if (!data) return UNKNOWN_STATUS;
    // An lb-bot from before `cancelled` was a state of its own wrote a cancel
    // as `failed` + `failureKind: 'cancelled'`; read both for one cycle.
    const rawState = str(data.state) || 'unknown';
    const legacyCancel = rawState === 'failed' && str(data.failureKind) === 'cancelled';
    const state = legacyCancel
        ? 'cancelled'
        : ((FILL_STATES.has(rawState as LbBotFillState) ? rawState : 'unknown') as LbBotFillState);
    // The Cancel rule: from the server when it states one, else the states it
    // would state for an older lb-bot.
    const cancellable =
        typeof data.cancellable === 'boolean'
            ? data.cancellable
            : state === 'searching' || state === 'queued' || state === 'downloading';
    return {
        activeFiles: num(data.activeFiles),
        album: str(data.album),
        // B-084: a key lb-bot did not send stays absent - not false, not 0.
        ...(typeof data.allFiles === 'boolean' ? { allFiles: data.allFiles } : {}),
        allowMp3: data.allowMp3 === true,
        artist: str(data.artist),
        attempts: num(data.attempts),
        bytesDone: num(data.bytesDone),
        bytesTotal: num(data.bytesTotal),
        cancellable,
        done: num(data.done),
        failed: num(data.failed),
        failureKind: legacyCancel ? '' : toFailureKind(data.failureKind),
        // B-650: `refusal`, `forceable`, `overruleNames`; a key lb-bot did not send stays absent.
        ...fillRefusalFields(data),
        groupId: str(data.groupId),
        ...(typeof data.leftOut === 'number' && Number.isFinite(data.leftOut)
            ? { leftOut: data.leftOut }
            : {}),
        mp3WouldHelp: data.mp3WouldHelp === true,
        percent: num(data.percent),
        quality: str(data.quality),
        reason: str(data.reason),
        releaseMbid: str(data.releaseMbid),
        // An lb-bot that predates the field sends nothing, which reads as false —
        // and the renderer treats "no failureKind" as unknown-so-offer-Retry, so
        // an older service does not lose the button.
        retryable: legacyCancel ? false : data.retryable === true,
        retryAt: num(data.retryAt),
        rgid: str(data.rgid),
        serverTime: num(data.serverTime),
        source: str(data.source),
        speedBps: num(data.speedBps),
        state,
        total: num(data.total),
        updatedAt: num(data.updatedAt),
        verifyGaveUp: data.verifyGaveUp === true,
    };
};
