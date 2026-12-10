import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { type PictureCache, prunedCache } from '../model/picture-queue';

/**
 * Deezer pictures by artist name, kept 7 days and at most 5,000 names (oldest go first). `""` is "looked,
 * found none" and is kept too, so a name with no picture is not asked about again until it expires.
 */
interface PictureCacheState {
    entries: PictureCache;
    set: (entries: Record<string, string>, at: number) => void;
}

export const usePictureCache = create<PictureCacheState>()(
    persist(
        (set) => ({
            entries: {},
            set: (entries, at) =>
                set((state) => {
                    const next = { ...state.entries };
                    for (const [name, url] of Object.entries(entries)) next[name] = { at, url };
                    return { entries: prunedCache(next, at) };
                }),
        }),
        {
            name: 'store_artist_pictures',
            partialize: (state) => ({ entries: state.entries }),
            version: 1,
        },
    ),
);
