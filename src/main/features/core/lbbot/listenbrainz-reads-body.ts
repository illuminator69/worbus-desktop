import type {
    LbBotArtistPopularity,
    LbBotListenBrainzChart,
    LbBotListenBrainzChartAlbum,
    LbBotListenBrainzChartArtist,
    LbBotPlaylistMissingAlbum,
    LbBotPlaylistsMissing,
    LbBotPopularityAlbum,
} from '/@/shared/types/lbbot-types';

/**
 * Discovery stage 2: the bodies of lb-bot's three ListenBrainz reads (`/lb/artist/popularity`,
 * `/lb/charts/listenbrainz`, `/lb/playlists/missing`, PROTOCOL §15) as the renderer gets them.
 *
 * Each is an allow-list of the contract's keys: nothing else lb-bot or a later version sends (a
 * host path, a peer) reaches the renderer. A row without a release-group id is dropped: every row
 * is joined to the library and opened by that id, never by name. Null in, null out: the fail-soft
 * read answered nothing, and the surface hides itself.
 *
 * Pure (type imports only), so `listenbrainz-reads-body.harness.ts` runs it.
 */

type Json = Record<string, unknown>;

const str = (value: unknown): string => (typeof value === 'string' ? value : '');
const num = (value: unknown): number => {
    const n = typeof value === 'string' ? Number(value) : (value as number);
    return Number.isFinite(n) ? n : 0;
};
const strList = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string' && !!v) : [];
const rows = (value: unknown): Json[] =>
    Array.isArray(value)
        ? value.filter((row): row is Json => !!row && typeof row === 'object')
        : [];

const toPopularityAlbum = (r: Json): LbBotPopularityAlbum[] => {
    const rgid = str(r.rgid);
    if (!rgid) return [];
    return [
        {
            listeners: num(r.listeners),
            plays: num(r.plays),
            popular: r.popular === true,
            rgid,
            secondaryTypes: strList(r.secondaryTypes),
            type: str(r.type),
        },
    ];
};

/**
 * `known: false` is ListenBrainz not knowing the artist (lb-bot reads its 401 so): no rows. A body
 * without `known` (none is expected) is known only when it carries rows.
 */
export const toArtistPopularity = (data: Json | null): LbBotArtistPopularity | null => {
    if (!data) return null;
    const albums = rows(data.albums).flatMap(toPopularityAlbum);
    const known = typeof data.known === 'boolean' ? data.known : albums.length > 0;
    return {
        albums: known ? albums : [],
        fetchedAt: num(data.fetchedAt),
        known,
        mbid: str(data.mbid),
    };
};

const toChartAlbum = (r: Json): LbBotListenBrainzChartAlbum[] => {
    const rgid = str(r.rgid);
    if (!rgid) return [];
    return [
        {
            artist: str(r.artist),
            artistMbids: strList(r.artistMbids),
            coverUrl: str(r.coverUrl),
            // Cover fix: absent is unknown, not false.
            ...(typeof r.hasCover === 'boolean' ? { hasCover: r.hasCover } : {}),
            plays: num(r.plays),
            releaseAlbumId: str(r.releaseAlbumId),
            releaseOwned: r.releaseOwned === true,
            rgid,
            title: str(r.title),
        },
    ];
};

const toChartArtist = (r: Json): LbBotListenBrainzChartArtist[] => {
    const name = str(r.name);
    if (!name) return [];
    return [
        {
            artistId: str(r.artistId),
            mbid: str(r.mbid),
            name,
            owned: r.owned === true,
            plays: num(r.plays),
        },
    ];
};

/** `ready: false` (ListenBrainz still computing the range) carries empty lists, whatever came. */
export const toListenBrainzChart = (data: Json | null): LbBotListenBrainzChart | null => {
    if (!data) return null;
    const ready = data.ready !== false;
    return {
        albums: ready ? rows(data.albums).flatMap(toChartAlbum) : [],
        artists: ready ? rows(data.artists).flatMap(toChartArtist) : [],
        fetchedAt: num(data.fetchedAt),
        range: str(data.range),
        ready,
    };
};

const toMissingAlbum = (r: Json): LbBotPlaylistMissingAlbum[] => {
    const rgid = str(r.rgid);
    if (!rgid) return [];
    return [
        {
            album: str(r.album),
            artist: str(r.artist),
            coverUrl: str(r.coverUrl),
            groupId: str(r.groupId),
            missingCount: num(r.missingCount),
            playlists: strList(r.playlists),
            rgid,
            total: num(r.total),
        },
    ];
};

export const toPlaylistsMissing = (data: Json | null): LbBotPlaylistsMissing | null => {
    if (!data) return null;
    const scannedAt = typeof data.scannedAt === 'number' ? data.scannedAt : null;
    return {
        albums: rows(data.albums).flatMap(toMissingAlbum),
        looseTracks: num(data.looseTracks),
        pendingRescan: num(data.pendingRescan),
        scannedAt,
    };
};
