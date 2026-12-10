import { type BrowseCaps } from '/@/renderer/features/browse/model/browse-tiles';
import {
    useLbBotAvailable,
    useLbBotRouteSupport,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';

/** What the hub and lb-bot can answer right now, in the terms the tile rule asks. */
export const useBrowseCaps = (): BrowseCaps => {
    const lbBot = useLbBotAvailable();
    const supports = useLbBotRouteSupport();
    return {
        chart: lbBot && supports('GET /lb/deezer/chart'),
        lbBot,
        lbChart: lbBot && supports('GET /lb/charts/listenbrainz'),
        picks: lbBot && supports('GET /lb/deezer/editorial'),
    };
};
