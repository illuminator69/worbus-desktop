/**
 * Why the library tools cannot be reached. `useLbBotAvailable` is one yes or no; it is also no while
 * the server is connected and is too old for a signed-in user, refuses this device, or has none. Settings,
 * Server says which (`capabilityLines`), so every other page says the same.
 *
 * Pure, for `server-away.harness.ts`; the words are en.json's `naviConnect.serverAway`, each without
 * its full stop so a page can add what it cannot do: "..., so new releases can't be shown."
 */
export type ServerAway = 'none' | 'refused' | 'tooOld' | 'unreachable';

export const serverAway = (hub: {
    connected: boolean;
    lbRefused: boolean;
    /** The server's last word on its library tools: with none, it names no route. */
    lbStatus: null | { available: boolean; routes: string[] };
    lbTooOld: boolean;
}): ServerAway => {
    // The flags are the last connection's until the next welcome.
    if (!hub.connected) return 'unreachable';
    if (hub.lbTooOld) return 'tooOld';
    if (hub.lbRefused) return 'refused';
    const { lbStatus } = hub;
    return lbStatus && !lbStatus.available && lbStatus.routes.length === 0 ? 'none' : 'unreachable';
};
