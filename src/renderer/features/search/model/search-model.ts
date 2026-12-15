/**
 * The search model: one pure description of what the quick panel and the search page draw.
 *
 * Every source (the library's four lists, MusicBrainz artists, MusicBrainz albums) settles on its own
 * as a `Half`. Nothing here knows about React, react-query or the renderer's types, so the same rules
 * serve the panel and the page and a harness can run them under node.
 *
 * Rules the rest of the search code leans on:
 *  - in-library rows come before outside rows, in every group, in every state;
 *  - an outside half that is still looking holds placeholder slots of the final count, so nothing
 *    below it moves when the answer lands;
 *  - a failed half is never the same as an empty one: "nothing found" needs every source to have
 *    answered empty.
 */

export interface Caps {
    albums: number;
    artists: number;
    outsideAlbums: number;
    outsideArtists: number;
    playlists: number;
    songs: number;
}

export type Half<T> =
    | { items: T[]; state: 'done' }
    | { state: 'failed' }
    | { state: 'idle' }
    | { state: 'looking' };

/** The library half carries its four lists as one value (a `Half` carries an array). */
export type LibraryHalf =
    | { items: LibraryHits; state: 'done' }
    | { state: 'failed' }
    | { state: 'idle' }
    | { state: 'looking' };

export interface LibraryHits {
    albums: Row[];
    artists: Row[];
    playlists: Row[];
    songs: Row[];
}

/** The fields of lb-bot's `LbBotAlbumCandidate` this model reads. */
export interface OutsideAlbum {
    artist: string;
    coverUrl: string;
    primaryType?: string;
    releaseAlbumId: string;
    releaseOwned: boolean;
    rgid: string;
    title: string;
    year?: string;
}

/** The fields of lb-bot's `LbBotArtistCandidate` this model reads. */
export interface OutsideArtist {
    country?: string;
    disambiguation?: string;
    imageUrl?: string;
    mbid: string;
    name: string;
    type?: string;
}

export interface Row {
    badge?: RowBadge;
    durationMs?: number;
    id: string;
    imageId?: null | string;
    imageUrl?: null | string;
    key: string;
    kind: RowKind;
    mbid?: string;
    /** An outside row the library already holds (its rgid is in the library half): opens the library album. */
    ownedInLibrary?: boolean;
    rgid?: string;
    subtitle: string;
    title: string;
}

export type RowBadge = 'inLibrary' | 'notInLibrary' | 'syncing';

/** The i18n key a badge is drawn with: one pill, three words. */
export const BADGE_KEY: Record<RowBadge, string> = {
    inLibrary: 'naviConnect.search.badgeInLibrary',
    notInLibrary: 'naviConnect.search.badgeNotInLibrary',
    syncing: 'naviConnect.search.badgeSyncing',
};

/** A row that is not in the library (or not synced into it yet): the ones with a Get button or an outside page. */
export const isOutsideOnly = (row: Row): boolean =>
    row.badge === 'notInLibrary' || row.badge === 'syncing';

/** Whether the library's own context menu can act on the row (it has a library id). */
export const rowHasMenu = (row: Row): boolean =>
    !isOutsideOnly(row) && (!row.ownedInLibrary || row.badge === 'inLibrary');

/**
 * The row's button group: the three play buttons and Save to playlist for a library song, album or
 * artist, the play buttons alone for a playlist, none for a row that is not in the library (or not
 * synced into it yet).
 */
export const rowActions = (row: Row): 'none' | 'play' | 'playAndSave' =>
    !rowHasMenu(row) ? 'none' : row.kind === 'playlist' ? 'play' : 'playAndSave';

export type RowKind = 'album' | 'artist' | 'playlist' | 'song';

export const PANEL_CAPS: Caps = {
    albums: 4,
    artists: 3,
    outsideAlbums: 4,
    outsideArtists: 3,
    playlists: 3,
    songs: 6,
};

export const PAGE_CAP = 50;

/**
 * How many library artists the search asks for, whatever the surface draws: an outside artist is
 * matched against all of them, so one ranked past the panel's three is still known to be owned. An
 * owned artist ranked past this for a very common word can still be missed.
 */
export const IDENTITY_CAP = 50;

/** On the page the outside halves hold a few more slots than the panel's: MusicBrainz rarely answers more. */
export const PAGE_CAPS: Caps = {
    albums: PAGE_CAP,
    artists: PAGE_CAP,
    outsideAlbums: 8,
    outsideArtists: 6,
    playlists: PAGE_CAP,
    songs: PAGE_CAP,
};

/** What the page's All view draws per group; each group's "See all" opens its own type chip. */
export const ALL_CAPS: Caps = {
    albums: 6,
    artists: 4,
    outsideAlbums: 6,
    outsideArtists: 4,
    playlists: 4,
    songs: 8,
};

export interface Group {
    outside: Half<Row>;
    owned: Row[];
    placeholders: number;
    type: GroupType;
}
/** A group with nothing to draw: no rows, no reserved slots and no failed half to say so. */
export const groupHidden = (g: Group): boolean =>
    g.owned.length === 0 &&
    (g.outside.state === 'done' ? g.outside.items.length === 0 : g.outside.state !== 'failed') &&
    g.placeholders === 0;
export type GroupType = 'albums' | 'artists' | 'playlists' | 'songs';
export interface LibraryIdentity {
    albumRgids: Set<string>;
    /** `mbid:<id>` (the library row has an MBID) or `name:<normalised name>` (it has none) -> library id. */
    artists: Map<string, string>;
    /** The library artist ids the surface draws as rows. */
    shownArtistIds: Set<string>;
}

/** The key a library artist is known by: its MBID alone when it has one, else its normalised name. */
export const artistKey = (a: { mbid?: string; name: string }): string =>
    a.mbid ? `mbid:${a.mbid}` : `name:${a.name.trim().toLowerCase()}`;

export interface OutsideHalves {
    albums: Half<Row>;
    artists: Half<Row>;
}

export type Scope = 'everything' | 'library' | 'outside';

export type TypeFilter = 'all' | GroupType;

const GROUP_ORDER: GroupType[] = ['artists', 'albums', 'songs', 'playlists'];

const ARTIST_IMAGE_NONE = null;

export const outsideRows = (
    artists: Half<OutsideArtist>,
    albums: Half<OutsideAlbum>,
    library: LibraryIdentity,
    caps: Pick<Caps, 'outsideAlbums' | 'outsideArtists'>,
): OutsideHalves => {
    let artistHalf: Half<Row>;
    if (artists.state === 'done') {
        const items: Row[] = [];
        for (const a of artists.items) {
            const libraryId =
                (a.mbid ? library.artists.get(`mbid:${a.mbid}`) : undefined) ??
                library.artists.get(`name:${a.name.trim().toLowerCase()}`);
            if (libraryId !== undefined && library.shownArtistIds.has(libraryId)) continue;
            items.push({
                badge: libraryId === undefined ? 'notInLibrary' : 'inLibrary',
                id: libraryId ?? a.mbid,
                imageId: ARTIST_IMAGE_NONE,
                imageUrl: a.imageUrl || null,
                key: `artist:mbid:${a.mbid}`,
                kind: 'artist',
                mbid: a.mbid,
                ownedInLibrary: libraryId === undefined ? undefined : true,
                subtitle: a.disambiguation || a.type || '',
                title: a.name,
            });
            if (items.length >= caps.outsideArtists) break;
        }
        artistHalf = { items, state: 'done' };
    } else {
        artistHalf = artists;
    }

    let albumHalf: Half<Row>;
    if (albums.state === 'done') {
        const items: Row[] = [];
        for (const a of albums.items) {
            const inLibrary = a.rgid !== '' && library.albumRgids.has(a.rgid);
            let badge: RowBadge | undefined;
            if (inLibrary) badge = undefined;
            else if (!a.releaseOwned) badge = 'notInLibrary';
            else if (!a.releaseAlbumId) badge = 'syncing';
            else badge = 'inLibrary';
            items.push({
                badge,
                id: a.releaseAlbumId,
                imageId: null,
                imageUrl: a.coverUrl || null,
                key: `album:rgid:${a.rgid}`,
                kind: 'album',
                ownedInLibrary: inLibrary || undefined,
                rgid: a.rgid,
                subtitle: a.artist,
                title: a.title,
            });
            if (items.length >= caps.outsideAlbums) break;
        }
        albumHalf = { items, state: 'done' };
    } else {
        albumHalf = albums;
    }

    return { albums: albumHalf, artists: artistHalf };
};

const outsideFor = (type: GroupType, outside: OutsideHalves): Half<Row> => {
    if (type === 'artists') return outside.artists;
    if (type === 'albums') return outside.albums;
    return { state: 'idle' };
};

const outsideCap = (type: GroupType, caps: Caps): number =>
    type === 'artists' ? caps.outsideArtists : type === 'albums' ? caps.outsideAlbums : 0;

const ownedFor = (type: GroupType, library: LibraryHits, caps: Caps): Row[] =>
    library[type].slice(0, caps[type]);

/**
 * The groups a surface draws, in order. `scope` 'library' hides every outside half; 'outside' keeps only
 * the outside rows that are not in the library (badged), and drops Songs and Playlists, which have none.
 */
export const typeGroups = (
    library: LibraryHits,
    outside: OutsideHalves,
    type: TypeFilter,
    scope: Scope,
    caps: Caps,
): Group[] => {
    const types = type === 'all' ? GROUP_ORDER : [type];
    const groups: Group[] = [];
    for (const t of types) {
        let half = outsideFor(t, outside);
        if (scope === 'library') half = { state: 'idle' };
        if (scope === 'outside' && half.state === 'done') {
            half = { items: half.items.filter(isOutsideOnly), state: 'done' };
        }
        const owned = scope === 'outside' ? [] : ownedFor(t, library, caps);
        if (scope === 'outside' && (t === 'songs' || t === 'playlists')) continue;
        groups.push({
            outside: half,
            owned,
            placeholders: half.state === 'looking' ? outsideCap(t, caps) : 0,
            type: t,
        });
    }
    return groups;
};

export type CappedGroup = Group & { more: number };

/**
 * The All view's groups: each cut to its `ALL_CAPS` size, with `more` = the rows not drawn (in the
 * library and outside). A typed chip keeps the longer `PAGE_CAPS` lists and does not go through here.
 * Reserved slots shrink to the outside cap, so a group does not hold room for rows it will not draw.
 */
export const allViewGroups = (groups: Group[]): CappedGroup[] =>
    groups.map((g) => {
        const ownedCap = ALL_CAPS[g.type];
        const outsideCapForType = outsideCap(g.type, ALL_CAPS);
        const owned = g.owned.slice(0, ownedCap);
        let outside = g.outside;
        let hiddenOutside = 0;
        if (outside.state === 'done' && outside.items.length > outsideCapForType) {
            hiddenOutside = outside.items.length - outsideCapForType;
            outside = { items: outside.items.slice(0, outsideCapForType), state: 'done' };
        }
        return {
            ...g,
            more: g.owned.length - owned.length + hiddenOutside,
            outside,
            owned,
            placeholders: Math.min(g.placeholders, outsideCapForType),
        };
    });

export type SearchPhase = 'nothingAnywhere' | 'nothingInLibrary' | 'results' | 'typing';

const libraryCount = (h: LibraryHits): number =>
    h.artists.length + h.albums.length + h.songs.length + h.playlists.length;

/**
 * Which whole-surface state to draw. A `failed` half is never empty, and an `idle` outside half is a
 * source that was not asked (no lb-bot, text too short) and does not hold "nothing found" back.
 */
export const searchPhase = (library: LibraryHalf, outside: OutsideHalves): SearchPhase => {
    if (library.state === 'idle' || library.state === 'looking') return 'typing';
    const outsideHalves = [outside.artists, outside.albums];
    if (library.state === 'failed') return 'results';
    const libraryEmpty = libraryCount(library.items) === 0;
    if (!libraryEmpty) return 'results';

    let outsideItems = 0;
    for (const h of outsideHalves) {
        if (h.state === 'looking' || h.state === 'failed') return 'results';
        if (h.state === 'done') outsideItems += h.items.length;
    }
    return outsideItems > 0 ? 'nothingInLibrary' : 'nothingAnywhere';
};

/** Whether MusicBrainz was asked at all: a short query, or no lb-bot, leaves both outside halves idle. */
export const nothingWasAskedOutside = (outside: OutsideHalves): boolean =>
    outside.artists.state !== 'idle' || outside.albums.state !== 'idle';

/** The page has typed text, the library answered, and no group (after scope and chip) has anything to show. */
export const pageHasNothingToDraw = (phase: SearchPhase, groups: Group[]): boolean =>
    phase !== 'typing' && groups.every(groupHidden);

export const libraryPlaylistHits = (
    playlists: { id: string; name: string }[],
    query: string,
    cap: number,
): Row[] => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const rows: Row[] = [];
    for (const p of playlists) {
        if (!p.name.toLowerCase().includes(q)) continue;
        rows.push({
            id: p.id,
            key: `playlist:${p.id}`,
            kind: 'playlist',
            subtitle: '',
            title: p.name,
        });
        if (rows.length >= cap) break;
    }
    return rows;
};
