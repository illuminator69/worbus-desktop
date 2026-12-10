/**
 * Whether Navidrome holds a real picture for an artist, from the record it sent: any of the three
 * image URLs non-empty, or an uploaded image. With all empty and no upload Navidrome draws its white
 * star placeholder, and a photo from elsewhere is better. (A local `artist.jpg` is served whatever
 * the URLs say; with empty URLs it reads `none` and Deezer's photo replaces it. Accepted.)
 *
 * Absent (Jellyfin, plain Subsonic, an older cache) is not `none`: it means trust the server.
 */
export type PictureHint = 'none' | 'real';

export const pictureHintOf = (record: {
    largeImageUrl?: null | string;
    mediumImageUrl?: null | string;
    smallImageUrl?: null | string;
    uploadedImage?: null | string;
}): PictureHint =>
    record.smallImageUrl || record.mediumImageUrl || record.largeImageUrl || record.uploadedImage
        ? 'real'
        : 'none';
