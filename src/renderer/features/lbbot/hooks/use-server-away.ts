import { useTranslation } from 'react-i18next';

import { useHubLink } from '/@/renderer/features/hub/hooks/use-hub-link';
import { hasHubCredential } from '/@/renderer/features/hub/utils/hub-credential';
import { useLbBotStatus } from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { serverAway } from '/@/renderer/features/lbbot/server-away';
import { useHubSecretHeld } from '/@/renderer/store/hub-set-up';
import { useHubStore } from '/@/renderer/store/hub.store';
import { useHubSettings } from '/@/renderer/store/settings.store';

/**
 * Why the library tools cannot be reached (`serverAway`), as a sentence without its full stop. Null
 * while the app is still connecting: a page then shows its skeleton, or nothing. It changes by itself
 * when the connection stands or the time for it is over.
 */
export const useServerAway = (): null | string => {
    const { t } = useTranslation();
    const link = useHubLink();
    const settings = useHubSettings();
    const credential = hasHubCredential(settings, useHubSecretHeld());
    const lbStatus = useLbBotStatus();
    const why = useHubStore((s) =>
        serverAway({
            authKnown: s.authKnown,
            credential,
            enabled: settings.enabled,
            lbRefused: s.lbRefused,
            lbStatus,
            lbTooOld: s.lbTooOld,
            link,
        }),
    );
    return why === 'connecting' ? null : t(`naviConnect.serverAway.${why}`);
};
