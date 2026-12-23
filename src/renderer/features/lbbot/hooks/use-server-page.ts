import { useCallback } from 'react';

import { useLbBotWebUrl } from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { lbPageUrl } from '/@/renderer/features/lbbot/lb-page-link';
import { useHubStore } from '/@/renderer/store/hub.store';
import { isPrivateAddress } from '/@/shared/utils/hub-addresses';

/** The address of one of lb-bot's own pages as reached from here now; null: it cannot be (`lbPageUrl`). */
export const useServerPage = (): ((path: string) => null | string) => {
    const webUrl = useLbBotWebUrl();
    const activeAddress = useHubStore((s) => s.server?.activeAddress ?? null);
    return useCallback(
        (path) => lbPageUrl(webUrl, activeAddress, isPrivateAddress, path),
        [activeAddress, webUrl],
    );
};
