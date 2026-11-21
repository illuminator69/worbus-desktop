/**
 * The query `GET /lb/clip` is asked with. The first four are the find as it always was. The album's
 * and the track's MusicBrainz identity (clips by identity: `rgid`, the release group; `release`, the
 * release whose tracklist the app shows; `recording`; and `disc` and `position` as a tiebreak) ride
 * along only when they have a value, so an older app, or a row without ids, asks exactly what it always
 * asked. lb-bot ignores a malformed one, so nothing is checked here beyond "has a value".
 */
export interface ClipFindArgs {
    album?: string;
    artist: string;
    disc?: number;
    durationMs?: number;
    position?: number;
    recording?: string;
    release?: string;
    rgid?: string;
    title: string;
}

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
