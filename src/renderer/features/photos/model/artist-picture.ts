import { type PictureHint, pictureHintOf } from '../../../../shared/utils/artist-picture-hint.ts';

export { type PictureHint, pictureHintOf };

export interface Picture {
    imageId: null | string;
    imageUrl: null | string;
}

/**
 * Which picture an artist gets. Pure; the hook feeds it what is cached.
 *
 * - owned, Navidrome says it holds a real picture: Navidrome's, always;
 * - owned, Navidrome says it holds none: Deezer's, else lb-bot's, else Navidrome's placeholder (which
 *   beats an empty circle);
 * - owned, no hint (Jellyfin, plain Subsonic, an older cache): Navidrome's, never a replacement;
 * - not owned: lb-bot's picture, else Deezer's, else none.
 */
export interface PictureInput {
    deezer?: null | string;
    imageId: null | string;
    lbImageUrl?: null | string;
    owned: boolean;
    pictureHint?: PictureHint;
}

export const pictureFor = (a: PictureInput): Picture => {
    if (a.owned) {
        if (a.pictureHint === 'none') {
            const outside = a.deezer || a.lbImageUrl || null;
            if (outside) return { imageId: null, imageUrl: outside };
        }
        return { imageId: a.imageId, imageUrl: null };
    }
    return { imageId: null, imageUrl: a.lbImageUrl || a.deezer || null };
};

/** Whether this artist's picture could come from Deezer at all, so the lookup should ask for it. */
export const needsDeezer = (a: PictureInput): boolean =>
    a.owned ? a.pictureHint === 'none' : !a.lbImageUrl;
