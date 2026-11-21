import type { ClipFindArgs } from '/@/shared/types/lbbot-types';

/**
 * The query `GET /lb/clip` is asked with: the find as it always was, plus the identity fields of
 * `ClipFindArgs` only when they have a value, so an older app or a row without ids asks exactly what
 * it always asked. lb-bot ignores a malformed one, so nothing is checked beyond "has a value".
 *
 * `request` already drops empty strings, so the string filters here are belt and braces; the numeric
 * ones are the ones that matter (`String(0)` is '0', which `request` would send).
 */
const wholePositive = (value: unknown): value is number =>
    typeof value === 'number' && Number.isInteger(value) && value > 0;

export const clipFindParams = (args: ClipFindArgs): Record<string, string> => ({
    album: args.album ?? '',
    artist: args.artist ?? '',
    ...(wholePositive(args.disc) ? { disc: String(args.disc) } : {}),
    durationMs:
        typeof args.durationMs === 'number' && args.durationMs > 0
            ? String(Math.round(args.durationMs))
            : '',
    ...(wholePositive(args.position) ? { position: String(args.position) } : {}),
    ...(args.recording ? { recording: args.recording } : {}),
    ...(args.release ? { release: args.release } : {}),
    ...(args.rgid ? { rgid: args.rgid } : {}),
    title: args.title ?? '',
});
