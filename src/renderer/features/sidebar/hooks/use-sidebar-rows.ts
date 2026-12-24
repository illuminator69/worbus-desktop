import { useEffect, useState } from 'react';

import { accountKey } from '/@/renderer/features/hub/utils/hub-roles';
import { useLbBotAnswered } from '/@/renderer/features/lbbot/hooks/use-lbbot';
import {
    keptRows,
    readRows,
    type SidebarRows,
    sidebarRows,
} from '/@/renderer/features/sidebar/utils/sidebar-groups';
import { useAuthStore } from '/@/renderer/store/auth.store';
import { useHubSetUp } from '/@/renderer/store/hub-set-up';
import { useHubConnected, useHubStore } from '/@/renderer/store/hub.store';
import { useSettingsStore } from '/@/renderer/store/settings.store';

const KEY = 'worbus_sidebar_rows';

const useAccount = (): null | string => useAuthStore((state) => accountKey(state.currentServer));

const useAnswered = (): boolean => {
    const connected = useHubConnected();
    return useLbBotAnswered() && connected;
};

/** The sidebar rows the server decides: what it offers, or between its answers what the last one gave. */
export const useSidebarRows = (offered: SidebarRows): SidebarRows => {
    const answered = useAnswered();
    const account = useAccount();
    // At start, before main has said whether this device is signed in, the settings alone decide.
    const unread = useHubStore((state) => !state.authKnown);
    const chosen = useSettingsStore((state) => Boolean(state.hub?.enabled && state.hub.url));
    const setUp = useHubSetUp() || (unread && chosen);
    const [kept, setKept] = useState(() => localStorage.getItem(KEY));

    const next = answered ? keptRows(offered, account) : kept;
    useEffect(() => {
        if (next === null) return;
        localStorage.setItem(KEY, next);
        setKept(next);
    }, [next]);

    return sidebarRows({ answered, offered, remembered: readRows(kept, account), setUp });
};

/** Whether the page at /downloads is called Downloads: as its sidebar row, between answers too. */
export const useDownloadsNamed = (shown: boolean): boolean => {
    const answered = useAnswered();
    const account = useAccount();
    const last = answered ? null : readRows(localStorage.getItem(KEY), account);
    return shown || last?.activity === 'downloads';
};
