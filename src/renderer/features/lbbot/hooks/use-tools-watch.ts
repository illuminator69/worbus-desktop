import isElectron from 'is-electron';
import { useEffect } from 'react';

import { toolsAsked, watchTools } from '/@/renderer/features/lbbot/tools-watch';
import { useHubRoles, useHubStore } from '/@/renderer/store/hub.store';

const lbBot = isElectron() ? window.api.lbBot : null;

/** Notices within seconds that the server's library tools are back (`tools-watch.ts`). Mounted once. */
export const useToolsWatch = (): void => {
    const { primary } = useHubRoles();
    const asked = useHubStore((s) =>
        toolsAsked({ connected: s.connected, lbStatus: s.lbStatus, primary }),
    );
    useEffect(() => {
        if (!asked || !lbBot) return undefined;
        const watch = watchTools({
            ask: () => lbBot.status(),
            shown: () => document.visibilityState === 'visible',
        });
        document.addEventListener('visibilitychange', watch.look);
        return () => {
            document.removeEventListener('visibilitychange', watch.look);
            watch.stop();
        };
    }, [asked]);
};
