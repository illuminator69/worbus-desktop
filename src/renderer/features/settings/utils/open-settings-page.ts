import { closeAllModals } from '@mantine/modals';

import { AppRoute } from '/@/renderer/router/routes';
import { useFullScreenPlayerStore } from '/@/renderer/store/full-screen-player.store';

/**
 * Every Settings button and menu item opens the one settings page. No router hook: the native menu's
 * effect is rendered above `<HashRouter>`, so this moves the hash itself, as `openSearchPage` does.
 * The full-screen player and visualizer lie over the page and close on a page change; on the settings
 * page already there is none, so they are closed here.
 */
export const openSettingsPage = (): void => {
    // A window left open (Manage servers) would cover the page.
    closeAllModals();
    if (window.location.hash.replace(/[?].*$/, '') !== `#${AppRoute.SETTINGS}`) {
        window.location.hash = AppRoute.SETTINGS;
    }
    useFullScreenPlayerStore
        .getState()
        .actions.setStore({ expanded: false, visualizerExpanded: false });
};
