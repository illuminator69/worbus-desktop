import { ipcRenderer } from 'electron';

const exit = () => {
    ipcRenderer.send('window-close');
};

const maximize = () => {
    ipcRenderer.send('window-maximize');
};

const minimize = () => {
    ipcRenderer.send('window-minimize');
};

const unmaximize = () => {
    ipcRenderer.send('window-unmaximize');
};

const about = () => {
    ipcRenderer.send('window-about');
};

const quit = () => {
    ipcRenderer.send('window-quit');
};

const devtools = () => {
    ipcRenderer.send('window-dev-tools');
};

const clearCache = (): Promise<void> => {
    return ipcRenderer.invoke('window-clear-cache');
};

/** The window was minimized or hidden (to the tray). Returns a disposer for this listener only. */
const onWentAway = (cb: () => void): (() => void) => {
    const handler = () => cb();
    ipcRenderer.on('window-went-away', handler);
    return () => ipcRenderer.removeListener('window-went-away', handler);
};

export const browser = {
    about,
    clearCache,
    devtools,
    exit,
    maximize,
    minimize,
    onWentAway,
    quit,
    unmaximize,
};

export type Browser = typeof browser;
