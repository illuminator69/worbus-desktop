import { AppRoute } from '/@/renderer/router/routes';
import { openAppPath } from '/@/renderer/utils/open-app-path';

/**
 * Every Settings button and menu item opens the one settings page. No router hook: the native menu's
 * effect is rendered above `<HashRouter>` (`openAppPath`).
 */
export const openSettingsPage = (): void => {
    const here = window.location.hash.replace(/^#/, '');
    // On the settings page already, its own section stays.
    openAppPath(here.replace(/[?].*$/, '') === AppRoute.SETTINGS ? here : AppRoute.SETTINGS);
};
