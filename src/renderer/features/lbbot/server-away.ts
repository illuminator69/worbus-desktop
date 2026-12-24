import type { HubLink } from '../settings/components/server/server-status';

/**
 * Why the library tools cannot be reached. `useLbBotAvailable` is one yes or no; it is also no while
 * the app is still connecting, while Connect is off, and while the server is connected and is too old
 * for a signed-in user, refuses this device, or has no library tools or none that answer. Settings,
 * Server says which (`capabilityLines`), so every other page says the same.
 *
 * Pure, for `server-away.harness.ts`; the words are en.json's `naviConnect.serverAway`, each without
 * its full stop so a page can add what it cannot do: "..., so new releases can't be shown."
 */
export type ServerAway =
    | 'connecting'
    | 'down'
    | 'none'
    | 'off'
    | 'refused'
    | 'tooOld'
    | 'unreachable';

export const serverAway = (hub: {
    /** Main has said whether this device is signed in. */
    authKnown: boolean;
    /** This device has something to connect with (`hasHubCredential`). */
    credential: boolean;
    enabled: boolean;
    lbRefused: boolean;
    /** The server's last word on its library tools; with none, it names no route. */
    lbStatus: null | undefined | { available: boolean; routes: string[] };
    lbTooOld: boolean;
    link: HubLink;
}): ServerAway => {
    const { lbStatus, link } = hub;
    if (link !== 'connected') {
        if (hub.enabled && !hub.authKnown) return 'connecting';
        if (link === 'refused') return link;
        // Never set up, and signed out of: the app does not try.
        if (link === 'off' || link === 'notConfigured' || !hub.credential) return 'off';
        return link;
    }
    // The flags are this connection's.
    if (hub.lbTooOld) return 'tooOld';
    if (hub.lbRefused) return 'refused';
    if (!lbStatus) return 'connecting';
    return lbStatus.available || lbStatus.routes.length > 0 ? 'down' : 'none';
};
