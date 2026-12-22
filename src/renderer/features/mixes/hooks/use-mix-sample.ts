import { useCallback, useRef, useState } from 'react';

import { useMixRunner } from '/@/renderer/features/mixes/hooks/use-mixes';
import { MixRun } from '/@/renderer/features/mixes/mix-engine';
import { Mix } from '/@/renderer/store';

interface Sample {
    building: boolean;
    /** The last build was refused or failed (already said in a toast). */
    failed: boolean;
    round: number;
    run: MixRun | null;
}

const EMPTY: Sample = { building: false, failed: false, round: 0, run: null };

/**
 * One build of a mix to look at, while its row is unfolded. A mix has no fixed contents, so "what is
 * in this" is only answered by running the recipe, and playing it to find out replaces what is on.
 *
 * - **Play plays the list on screen.** `playGenerated` takes these tracks; a second run would give
 *   other ones and make the list a lie.
 * - **Looking is not playing.** `generate` does not `touchMix`.
 * - A build that lands after the row was folded (or asked again) is dropped.
 */
export const useMixSample = (mix: Mix) => {
    const { generate, playGenerated } = useMixRunner();
    const [sample, setSample] = useState(EMPTY);
    const asked = useRef(0);

    const build = useCallback(async () => {
        const mine = ++asked.current;
        setSample((now) => ({ ...now, building: true, failed: false }));
        const run = await generate(mix);
        if (mine !== asked.current) return;
        setSample((now) => ({
            building: false,
            failed: run === null,
            round: now.round + 1,
            // Refused the second time: the set that is there stays, and can still be played.
            run: run ?? now.run,
        }));
    }, [generate, mix]);

    const forget = useCallback(() => {
        asked.current += 1;
        setSample(EMPTY);
    }, []);

    return { ...sample, build, forget, playGenerated };
};
