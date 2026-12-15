import { createContext, useContext } from 'react';

/**
 * The Browse frame's context, modelled on the Library frame's: a page inside it draws no tile row and
 * no title of its own, the frame owns both.
 */
export type BrowseFrameValue = { inFrame: boolean };

export const BrowseFrameContext = createContext<BrowseFrameValue>({ inFrame: false });

export const useBrowseFrame = (): BrowseFrameValue => useContext(BrowseFrameContext);

// The location keys the mounted frame has seen: the current one and the one before it. Both are
// cleared when the frame unmounts, so entering Browse from elsewhere, or Back from an album page,
// finds no previous key.
let frameLastKey: null | string = null;
let framePrevKey: null | string = null;

/** Called by the frame in an effect on every location change. */
export const recordBrowseLocation = (key: string): void => {
    if (key === frameLastKey) return;
    framePrevKey = frameLastKey;
    frameLastKey = key;
};

/** Called by the frame when it unmounts. */
export const clearBrowseLocation = (): void => {
    frameLastKey = null;
    framePrevKey = null;
};

/**
 * Whether the page now mounting at `key` was reached from another page inside the frame (a tile
 * switch). A lazy page mounts after the frame has recorded its key, so the key before it is the one
 * that counts then.
 */
export const cameFromBrowse = (key: string): boolean =>
    (frameLastKey === key ? framePrevKey : frameLastKey) !== null;
