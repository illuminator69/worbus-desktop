/**
 * Why "Search by sound" can or cannot answer, read off one probe of AudioMuse (through the hub or
 * direct). Shared by the main process (which probes) and the renderer (which words it). Only an
 * explicit `false` counts against a link: `null` is a link that was not asked (a direct route has no hub).
 */

export interface ClapProbe {
    analysed: boolean | null;
    clapEnabled: boolean | null;
    configured: boolean;
    hubReachable: boolean | null;
    upstreamReachable: boolean | null;
}

export type ClapReason =
    | 'clap-off'
    | 'hub-unreachable'
    | 'not-analyzed'
    | 'not-configured'
    | 'ok'
    | 'unreachable';

export const clapReason = (probe: ClapProbe): ClapReason => {
    if (!probe.configured) return 'not-configured';
    if (probe.hubReachable === false) return 'hub-unreachable';
    if (probe.upstreamReachable === false) return 'unreachable';
    if (probe.clapEnabled === false) return 'clap-off';
    if (probe.analysed === false) return 'not-analyzed';
    return 'ok';
};

/** The row is hidden until the probe answers, and for good when AudioMuse is not set up. */
export const soundRowShown = (reason: ClapReason | undefined): boolean =>
    reason !== undefined && reason !== 'not-configured';

/** English fallbacks, with a colon where the boards drew a dash; the app reads them from i18n. */
export const REASON_TEXT: Record<Exclude<ClapReason, 'not-configured' | 'ok'>, string> = {
    'clap-off': 'Unavailable: sound search is switched off',
    'hub-unreachable': "Unavailable: can't reach your Worbus Server",
    'not-analyzed': "Unavailable: your library hasn't been analyzed by AudioMuse yet",
    unreachable: "Unavailable: sound search isn't answering",
};

export const reasonText = (r: ClapReason): string =>
    r === 'ok' || r === 'not-configured' ? '' : REASON_TEXT[r];
