import { closeAllModals } from '@mantine/modals';

import { useFullScreenPlayerStore } from '/@/renderer/store/full-screen-player.store';

/**
 * Opens one of the app's pages from outside the router: a message's button, the native menu. No router
 * hook: those are drawn above `<HashRouter>`, where `useNavigate` throws, so this moves the hash itself.
 * An open window would cover the page. The full-screen player and visualizer lie over it and close on a
 * page change; on the page already there is none, so they are closed here.
 */
export const openAppPath = (path: string): void => {
    closeAllModals();
    if (window.location.hash !== `#${path}`) window.location.hash = path;
    useFullScreenPlayerStore
        .getState()
        .actions.setStore({ expanded: false, visualizerExpanded: false });
};
