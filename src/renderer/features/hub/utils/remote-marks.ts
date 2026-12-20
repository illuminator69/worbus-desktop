/**
 * B-668: the stars and the heart of a track in the hub's queue, as a controller draws them.
 *
 * The wire `rating` and `favorite` are optional. Worbus for Android never sends them, and a desktop
 * that takes a session over by transfer does not republish the queue, so the hub can go on serving
 * a copy without them while the song is rated in Navidrome. Absent means "not said", so the song
 * the controller fetched for the track (getSongDetail) decides. A wire `rating: null` is a
 * publisher saying "unrated" and stands.
 *
 * Pure: nothing from `/@/`, so the harness runs it under `node --test`.
 */

interface SongMarks {
    userFavorite?: boolean | null;
    userRating?: null | number;
}

interface WireMarks {
    favorite?: boolean | null;
    rating?: null | number;
}

export const remoteMarks = (
    track: WireMarks,
    resolved: null | SongMarks | undefined,
): { userFavorite: boolean; userRating: null | number } => ({
    userFavorite: track.favorite ?? resolved?.userFavorite ?? false,
    userRating: track.rating !== undefined ? track.rating : (resolved?.userRating ?? null),
});

/**
 * A local rating or favourite, written into the fetched songs too. The mirror patch alone lasts
 * only until the next `session` frame, which brings back a track without marks; the fetched song
 * is then what is drawn, so it has to carry the new value. Only songs already fetched change.
 */
export const patchMarks = <T extends SongMarks>(
    cache: Map<string, T>,
    ids: readonly string[],
    patch: Partial<SongMarks>,
): void => {
    for (const id of ids) {
        const song = cache.get(id);
        if (song) cache.set(id, { ...song, ...patch });
    }
};
