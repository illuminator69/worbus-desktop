import type {
    LbBotGapSource,
    LbBotSourceCoverage,
    LbBotSourceFile,
} from '../../../../shared/types/lbbot-types.ts';

/**
 * One ranked Soulseek folder as `/lb/album/sources` and `/lb/gap` carry it, rebuilt for the
 * renderer. Pure (`source-row.harness.ts`); moved out of `index.ts` so the rebuild can be tested
 * where it happens (B-650).
 */

type Json = Record<string, unknown>;

const str = (value: unknown): string => (typeof value === 'string' ? value : '');
const num = (value: unknown): number => {
    const n = typeof value === 'string' ? Number(value) : (value as number);
    return Number.isFinite(n) ? n : 0;
};

const strList = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

export const toCoverage = (value: unknown): LbBotSourceCoverage => {
    const r = (value ?? {}) as Json;
    return {
        haveTracks: num(r.haveTracks),
        totalTracks: num(r.totalTracks),
        unmatched: strList(r.unmatched),
    };
};

export const toSourceFile = (row: unknown): LbBotSourceFile[] => {
    if (!row || typeof row !== 'object') return [];
    const r = row as Json;
    const match = r.matchedTo;
    return [
        {
            accepted: r.accepted !== false,
            bitrate: num(r.bitrate),
            durationSec: num(r.durationSec),
            ext: str(r.ext),
            filename: str(r.filename),
            // Null is meaningful, not missing: a file matching no tracklist slot
            // is the tell that a folder is the wrong album however plausible its
            // name reads. Never collapse it to an empty object.
            matchedTo:
                match && typeof match === 'object'
                    ? {
                          basis: str((match as Json).basis),
                          position: str((match as Json).position),
                          title: str((match as Json).title),
                      }
                    : null,
            sizeMb: num(r.sizeMb),
        },
    ];
};

export const toSource = (row: unknown): LbBotGapSource[] => {
    if (!row || typeof row !== 'object') return [];
    const r = row as Json;
    return [
        {
            albumMatch: num(r.albumMatch),
            albumMatchOk: r.albumMatchOk === true,
            // B-019: a missing field is lb-bot's own `True` default — verified.
            artistVerified: r.artistVerified !== false,
            bitrate: str(r.bitrate),
            coverage: str(r.coverage),
            coverageDetail: toCoverage(r.coverageDetail),
            coverageFull: r.coverageFull === true,
            // B-084: absent stays absent (unknown), never 0 - and a gap-fill row has none.
            ...(typeof r.extraFiles === 'number' && Number.isFinite(r.extraFiles)
                ? { extraFiles: r.extraFiles }
                : {}),
            fileCount: num(r.fileCount),
            files: Array.isArray(r.files) ? r.files.flatMap(toSourceFile) : [],
            filesTruncated: r.filesTruncated === true,
            flags: strList(r.flags),
            folder: str(r.folder),
            format: str(r.format),
            freeSlot: r.freeSlot === true,
            id: num(r.id),
            peer: str(r.peer),
            // B-650: absent stays absent (an lb-bot that does not check): not known.
            ...(typeof r.otherVersions === 'boolean' ? { otherVersions: r.otherVersions } : {}),
            queueLength: num(r.queueLength),
            rank: num(r.rank),
            recommendation: str(r.recommendation),
            recommended: r.recommended === true,
            score: num(r.score),
            size: str(r.size),
            speedMbps: num(r.speedMbps),
        },
    ];
};
