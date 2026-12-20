/**
 * The failure kinds lb-bot names on a fill (`failureKind`), read once so an unknown string never
 * reaches the vocabulary's switch (it would silently fall through both the label and the button).
 * Pure and import-free; tested by `lbbot-failure-kind.harness.ts`.
 */

import type { LbBotFailureKind } from '../types/lbbot-types.ts';

/** `filed_elsewhere` (B-574, contract C2): the downloaded folder was filed as another album. */
export const FAILURE_KINDS = new Set<LbBotFailureKind>([
    'filed_elsewhere',
    'format_rejected',
    'mb_unavailable',
    'no_source',
    'placement_failed',
    'transfer_failed',
]);

export const toFailureKind = (value: unknown): LbBotFailureKind => {
    const kind = (typeof value === 'string' ? value : '') as LbBotFailureKind;
    return FAILURE_KINDS.has(kind) ? kind : '';
};
