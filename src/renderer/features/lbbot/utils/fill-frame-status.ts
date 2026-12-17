// Relative imports and type-only imports: the harness runs this file under `node --test`.
import type {
    LbBotFillFrame,
    LbBotFillState,
    LbBotFillStatus,
} from '../../../../shared/types/lbbot-types.ts';

import { fillRefusalFields } from '../../../../shared/utils/lbbot-fill-extras.ts';

/**
 * A hub `fill` frame's album shape read as a status (`applyFillFrame` in hooks/use-lbbot.ts). Pure
 * (`fill-frame-status.harness.ts`); moved out of the hook so the read can be tested (B-650).
 */

const str = (value: unknown): string => (typeof value === 'string' ? value : '');
const num = (value: unknown): number =>
    typeof value === 'number' && Number.isFinite(value) ? value : 0;

const FILL_STATES: ReadonlySet<string> = new Set<LbBotFillState>([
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

/** A `fill` frame's album shape, read with the same rules the main process
 *  applies to a status body — the frame IS that body, minus the file list. */
export const fillFrameToStatus = (frame: LbBotFillFrame): LbBotFillStatus => {
    const rawState = str(frame.state) || 'unknown';
    const state = (FILL_STATES.has(rawState) ? rawState : 'unknown') as LbBotFillState;
    return {
        activeFiles: num(frame.activeFiles),
        album: str(frame.album),
        // B-084: a frame without the key (an older hub rebuilds it) leaves it undefined.
        ...(typeof frame.allFiles === 'boolean' ? { allFiles: frame.allFiles } : {}),
        allowMp3: frame.allowMp3 === true,
        artist: str(frame.artist),
        attempts: num(frame.attempts),
        bytesDone: num(frame.bytesDone),
        bytesTotal: num(frame.bytesTotal),
        cancellable:
            typeof frame.cancellable === 'boolean'
                ? frame.cancellable
                : state === 'searching' || state === 'queued' || state === 'downloading',
        done: num(frame.done),
        failed: num(frame.failed),
        failureKind: str(frame.failureKind) as LbBotFillStatus['failureKind'],
        // B-650: `refusal`, `forceable`, `overruleNames`; a frame without one leaves it absent.
        ...fillRefusalFields(frame),
        groupId: str(frame.groupId),
        ...(typeof frame.leftOut === 'number' && Number.isFinite(frame.leftOut)
            ? { leftOut: frame.leftOut }
            : {}),
        mp3WouldHelp: frame.mp3WouldHelp === true,
        percent: num(frame.percent),
        quality: str(frame.quality),
        reason: str(frame.reason),
        releaseMbid: str(frame.releaseMbid),
        retryable: frame.retryable === true,
        retryAt: num(frame.retryAt),
        rgid: str(frame.rgid),
        serverTime: num(frame.serverTime),
        source: str(frame.source),
        speedBps: num(frame.speedBps),
        state,
        total: num(frame.total),
        updatedAt: num(frame.updatedAt),
        verifyGaveUp: frame.verifyGaveUp === true,
    };
};
