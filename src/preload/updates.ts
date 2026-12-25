import type { UpdateCheckAnswer, UpdateOffer, UpdateProgress } from '/@/shared/types/updates';

import { ipcRenderer } from 'electron';

// Update popups (I-086): the renderer's side of main/features/core/updates.

const subscribe = <T>(channel: string, cb: (value: T) => void): (() => void) => {
    const handler = (_event: unknown, value: T) => cb(value);
    ipcRenderer.on(channel, handler);
    return () => ipcRenderer.removeListener(channel, handler);
};

export const updates = {
    autoGet: (): Promise<boolean> => ipcRenderer.invoke('update-auto-get'),
    autoSet: (on: boolean): Promise<void> => ipcRenderer.invoke('update-auto-set', on),
    check: (manual: boolean): Promise<UpdateCheckAnswer> =>
        ipcRenderer.invoke('update-check', manual),
    download: (): Promise<void> => ipcRenderer.invoke('update-download'),
    later: (version: string): Promise<void> => ipcRenderer.invoke('update-later', version),
    offer: (): Promise<null | UpdateOffer> => ipcRenderer.invoke('update-offer-get'),
    onOffer: (cb: (offer: UpdateOffer) => void) => subscribe('update-offer', cb),
    onProgress: (cb: (progress: UpdateProgress) => void) => subscribe('update-progress', cb),
    progress: (): Promise<UpdateProgress> => ipcRenderer.invoke('update-progress-get'),
    skip: (version: string): Promise<void> => ipcRenderer.invoke('update-skip', version),
};
