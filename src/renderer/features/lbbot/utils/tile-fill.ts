// Relative imports: the harness runs this file under `node --test`.
import type { LbBotFillState } from '../../../../shared/types/lbbot-types.ts';
import type { ActiveFill } from '../stores/active-fills.store.ts';

import { SHORT_STATE } from '../fill-vocabulary.ts';

/** What an album tile says of its download, in place of "Not in library". */
export interface TileFill {
    failed: boolean;
    /** Just landed: Get has nothing to do, whatever the tile's list still says. */
    landed: boolean;
    percent: number;
    /** Being asked for or under way: Get has nothing to do. */
    running: boolean;
    word: string;
}

/** The feeds' longest `staleTime`: until a list is read again it still calls a landed album missing. */
const LANDED_MS = 60 * 60 * 1000;

/**
 * One release's download as every tile draws it, from the ledger's row (keyed by release group).
 * `asked`: Get was pressed and lb-bot has not taken the download yet. Null: nothing to say, the tile
 * keeps its ownership word (an hour after it landed the library says it; a row nobody follows any more
 * is neither running nor failed).
 */
export const tileFill = (
    fill: Pick<ActiveFill, 'finishedAt' | 'outcome' | 'percent' | 'settled' | 'state'> | undefined,
    asked: boolean,
    now = Date.now(),
): null | TileFill => {
    const running = !!fill && !fill.settled;
    if (!running && asked) {
        return {
            failed: false,
            landed: false,
            percent: 0,
            running: true,
            word: SHORT_STATE.searching!,
        };
    }
    if (!fill) return null;
    const landed =
        fill.settled && fill.outcome === 'done' && now - (fill.finishedAt ?? 0) < LANDED_MS;
    if (fill.settled && !landed && fill.outcome !== 'failed' && fill.outcome !== 'cancelled') {
        return null;
    }
    const word = SHORT_STATE[(fill.state || 'searching') as LbBotFillState];
    if (!word && !running) return null;
    return {
        failed: fill.state === 'failed',
        landed,
        percent: running ? (fill.percent ?? 0) : 0,
        running,
        word: word ?? SHORT_STATE.searching!,
    };
};
