/**
 * Why the library tools cannot be reached. `useLbBotAvailable` is one yes or no; it is also no while
 * the server is connected and is too old for a signed-in user, or refuses this device. Settings,
 * Server says which (`capabilityLines`), so every other page says the same.
 *
 * Pure, for `server-away.harness.ts`; the words are en.json's `naviConnect.serverAway`, each without
 * its full stop so a page can add what it cannot do: "..., so new releases can't be shown."
 */
export type ServerAway = 'refused' | 'tooOld' | 'unreachable';

export const serverAway = (hub: {
    connected: boolean;
    lbRefused: boolean;
    lbTooOld: boolean;
}): ServerAway => {
    // The flags are the last connection's until the next welcome.
    if (!hub.connected) return 'unreachable';
    if (hub.lbTooOld) return 'tooOld';
    return hub.lbRefused ? 'refused' : 'unreachable';
};
