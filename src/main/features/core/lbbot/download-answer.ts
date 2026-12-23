import type { LbBotDownloadResult } from '../../../../shared/types/lbbot-types.ts';

/**
 * `POST /lb/album/download`'s answer as the renderer gets it. Pure (`download-answer.harness.ts`).
 * `result` is main's request helper's answer: on a refusal `error` already holds lb-bot's own
 * sentence where it wrote one (`describeFailure`), and `code` its machine-readable reason.
 */

type Json = Record<string, unknown>;

const str = (value: unknown): string => (typeof value === 'string' ? value : '');

export const downloadAnswer = (result: {
    code?: string;
    data: Json | null;
    error: string;
    ok: boolean;
    status: number;
}): LbBotDownloadResult => {
    const data = result.data;
    const resolved = (data?.resolved ?? {}) as Json;
    const ok = result.ok && data?.ok === true;
    const code = ok ? '' : result.code || str(data?.code);
    return {
        // B-084: the echo of `allFiles`; absent stays undefined (an older hub or lb-bot).
        ...(typeof data?.allFiles === 'boolean' ? { allFiles: data.allFiles } : {}),
        ...(code ? { code } : {}),
        // A 200 carrying `ok: false` is lb-bot refusing for its own reason - which it states in
        // `error`, and which is the sentence worth showing.
        error: ok ? '' : result.error || str(data?.error) || 'Your Worbus Server refused that.',
        existing: data?.existing === true,
        ok,
        // B-650: the echo of `overruleNames`; absent stays undefined, as `allFiles`' does.
        ...(typeof data?.overruleNames === 'boolean' ? { overruleNames: data.overruleNames } : {}),
        releaseMbid: str(resolved.release_mbid),
        status: result.status,
    };
};
