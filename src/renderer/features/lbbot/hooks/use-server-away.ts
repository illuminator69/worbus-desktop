import { useTranslation } from 'react-i18next';

import { serverAway } from '/@/renderer/features/lbbot/server-away';
import { useHubStore } from '/@/renderer/store/hub.store';

/** Why the library tools cannot be reached (`serverAway`), as a sentence without its full stop. */
export const useServerAway = (): string => {
    const { t } = useTranslation();
    return t(`naviConnect.serverAway.${useHubStore(serverAway)}`);
};
