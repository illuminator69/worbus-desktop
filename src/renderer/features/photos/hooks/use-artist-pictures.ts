import isElectron from 'is-electron';
import { useEffect, useMemo } from 'react';

import { needsDeezer, type Picture, pictureFor, type PictureInput } from '../model/artist-picture';
import { createPictureQueue } from '../model/picture-queue';
import { usePictureCache } from '../store/picture-cache';

import {
    useLbBotAvailable,
    useLbBotRouteSupport,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';

const lbBot = isElectron() ? window.api.lbBot : null;

/** One queue for the app: batches are made across every surface that is on screen at once. */
const queue = createPictureQueue({
    fetch: (names) =>
        lbBot ? lbBot.artistPictures(names) : Promise.resolve({ ok: false as const, status: 404 }),
    getCache: () => usePictureCache.getState().entries,
    now: () => Date.now(),
    schedule: (fn, delayMs) => {
        setTimeout(fn, delayMs ?? 150);
    },
    setEntries: (entries, at) => usePictureCache.getState().set(entries, at),
});

/**
 * The picture to draw for an artist: Navidrome's id, or a URL from lb-bot or Deezer (`pictureFor`).
 * An artist whose picture could come from Deezer is queued while its surface is mounted and dropped
 * when it unmounts, so a virtualised list asks for what is on screen and nothing else. The picture
 * lands in a box the surface already sized: this hook only changes what `ItemImage` is given.
 */
export const useArtistPicture = (a: Omit<PictureInput, 'deezer'> & { name: string }): Picture => {
    const cached = usePictureCache((state) => state.entries[a.name]?.url || null);
    // Only while lb-bot is there and the hub serves the route: an older hub is never asked.
    const available = useLbBotAvailable();
    const served = useLbBotRouteSupport()('GET /lb/artist/pictures');
    const wants = needsDeezer(a) && !!a.name && available && served;

    useEffect(() => {
        if (!wants) return;
        queue.want(a.name);
        return () => queue.unwant(a.name);
    }, [wants, a.name]);

    return useMemo(
        () =>
            pictureFor({
                deezer: cached,
                imageId: a.imageId,
                lbImageUrl: a.lbImageUrl,
                owned: a.owned,
                pictureHint: a.pictureHint,
            }),
        [cached, a.imageId, a.lbImageUrl, a.owned, a.pictureHint],
    );
};
