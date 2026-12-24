import { useEffect, useState } from 'react';

import {
    CONNECT_GRACE_MS,
    HubLink,
    hubLink,
} from '/@/renderer/features/settings/components/server/server-status';
import { useHubStore } from '/@/renderer/store/hub.store';
import { useHubSettings } from '/@/renderer/store/settings.store';

/** A clock that ticks once when the "connecting" window ends, so the line can change by itself. */
const useNowAfter = (attemptAt: number, running: boolean): number => {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        setNow(Date.now());
        if (!running) return undefined;
        const wait = attemptAt + CONNECT_GRACE_MS - Date.now() + 50;
        if (wait <= 0) return undefined;
        const timer = setTimeout(() => setNow(Date.now()), wait);
        return () => clearTimeout(timer);
    }, [attemptAt, running]);
    return now;
};

/** The connection to the Worbus Server as Settings names it (`hubLink`), for every page that does. */
export const useHubLink = (): HubLink => {
    const { enabled, token, url } = useHubSettings();
    const attemptAt = useHubStore((s) => s.attemptAt);
    const authRefused = useHubStore((s) => s.authRefused);
    const connected = useHubStore((s) => s.connected);
    const opening = useHubStore((s) => (s.server?.activeAddress ?? null) !== null);
    const signedIn = useHubStore((s) => s.authSignedIn);
    const now = useNowAfter(attemptAt, enabled && !connected);
    return hubLink({
        attemptAt,
        authRefused,
        connected,
        enabled,
        now,
        opening,
        signedIn,
        token,
        url,
    });
};
