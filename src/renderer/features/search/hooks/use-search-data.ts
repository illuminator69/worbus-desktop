import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef } from 'react';

import { useLbBotAvailable } from '/@/renderer/features/lbbot/hooks/use-lbbot';
import {
    useLbBotAlbumLookupChecked,
    useLbBotArtistSearch,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { playlistsQueries } from '/@/renderer/features/playlists/api/playlists-api';
import { searchQueries } from '/@/renderer/features/search/api/search-api';
import {
    mayKeepRows,
    outsideHalf,
    termsSinceClear,
} from '/@/renderer/features/search/model/query-keyed';
import {
    artistKey,
    type Caps,
    type Half,
    IDENTITY_CAP,
    type LibraryHalf,
    type LibraryHits,
    libraryPlaylistHits,
    type OutsideHalves,
    outsideRows,
    type Row,
} from '/@/renderer/features/search/model/search-model';
import { useRetry } from '/@/renderer/features/shared/hooks/use-retry';
import { useCurrentServerId } from '/@/renderer/store';
import { useDebouncedValue } from '/@/shared/hooks/use-debounced-value';
import {
    type Album,
    type AlbumArtist,
    PlaylistListSort,
    type Song,
    SortOrder,
} from '/@/shared/types/domain-types';
import { LbBotAlbumCandidate, LbBotArtistCandidate } from '/@/shared/types/lbbot-types';

/** The library half does not wait on a long pause: one search3 round trip after this. */
export const LIBRARY_DEBOUNCE_MS = 60;
/** The outside half costs lb-bot two MusicBrainz seconds a keystroke, so it waits longer. */
export const OUTSIDE_DEBOUNCE_MS = 400;
export const OUTSIDE_MIN_LENGTH = 3;

export interface SearchData {
    /** The library's own objects by row key, for the context menu and playing a row. */
    entities: Record<string, Album | AlbumArtist | Song>;
    library: LibraryHalf;
    outside: OutsideHalves;
    outsideAlbums: Half<LbBotAlbumCandidate>;
    outsideArtists: Half<LbBotArtistCandidate>;
    retryAlbums: () => void;
    retryArtists: () => void;
    /** A pressed Retry whose answer is not in yet, per outside half. */
    retrying: { albums: boolean; artists: boolean };
}

const albumRow = (a: Album): Row => ({
    id: a.id,
    imageId: a.imageId,
    imageUrl: a.imageUrl,
    key: `album:${a.id}`,
    kind: 'album',
    rgid: a.mbzReleaseGroupId ?? undefined,
    subtitle: a.albumArtists.map((x) => x.name).join(', '),
    title: a.name,
});

const artistRow = (a: AlbumArtist): Row => ({
    id: a.id,
    imageId: a.imageId,
    imageUrl: a.imageUrl,
    key: `artist:${a.id}`,
    kind: 'artist',
    mbid: a.mbz ?? undefined,
    subtitle: '',
    title: a.name,
});

export const songRow = (s: Song): Row => ({
    durationMs: s.duration,
    id: s.id,
    imageId: s.imageId,
    imageUrl: s.imageUrl,
    key: `song:${s.id}`,
    kind: 'song',
    subtitle: [s.artists.map((x) => x.name).join(', '), s.album].filter(Boolean).join(' · '),
    title: s.name,
});

/**
 * The three halves of a search, each keyed by the query it answers:
 *  - the library (one `search3` plus the cached playlist list filtered locally), after 60 ms;
 *  - MusicBrainz artists and MusicBrainz albums (lb-bot), after 400 ms and 3 characters, each settling
 *    and failing on its own.
 * An outside half is `looking` from the first keystroke until its answer for THIS query lands, so a
 * further keystroke keeps the placeholders and an answer for an older query is never drawn.
 */
export const useSearchData = (
    query: string,
    opts: { caps: Caps; enabled: boolean },
): SearchData => {
    const { caps, enabled } = opts;
    const serverId = useCurrentServerId();
    const lbAvailable = useLbBotAvailable();

    const typed = query.trim();
    const [libraryTerm = ''] = useDebouncedValue(typed, LIBRARY_DEBOUNCE_MS);
    const [outsideTerm = ''] = useDebouncedValue(typed, OUTSIDE_DEBOUNCE_MS);

    // The terms typed since the field was last clear. Rows stay between keystrokes of one search (never
    // blank), so the previous answer is the placeholder only when it was asked for one of these terms:
    // after a clear, the next word never shows the earlier word's rows.
    const typedSinceClear = useRef<ReadonlySet<string>>(new Set());
    useEffect(() => {
        typedSinceClear.current = termsSinceClear(typedSinceClear.current, typed);
    }, [typed]);

    const libraryOn = enabled && libraryTerm !== '';
    const search = useQuery({
        ...searchQueries.search({
            query: {
                albumArtistLimit: IDENTITY_CAP,
                albumLimit: caps.albums,
                query: libraryTerm,
                songLimit: caps.songs,
            },
            serverId,
        }),
        enabled: libraryOn,
        placeholderData: (previous, previousQuery) => {
            const askedFor = (previousQuery?.queryKey[3] as undefined | { query?: string })?.query;
            return askedFor !== undefined && mayKeepRows(typedSinceClear.current, askedFor)
                ? previous
                : undefined;
        },
        staleTime: 30 * 1000,
    });

    const playlists = useQuery(
        playlistsQueries.list({
            options: { enabled: enabled && typed !== '', staleTime: 1000 * 60 * 5 },
            query: { sortBy: PlaylistListSort.NAME, sortOrder: SortOrder.ASC, startIndex: 0 },
            serverId,
        }),
    );

    const outsideOn = enabled && lbAvailable && outsideTerm.length >= OUTSIDE_MIN_LENGTH;
    const wantsOutside = enabled && lbAvailable && typed.length >= OUTSIDE_MIN_LENGTH;
    const artistQuery = useLbBotArtistSearch(outsideOn ? outsideTerm : '', { images: true });
    const albumQuery = useLbBotAlbumLookupChecked(outsideOn ? outsideTerm : '');

    const { retry: retryArtists, retrying: retryingArtists } = useRetry(artistQuery.refetch);
    const { retry: retryAlbums, retrying: retryingAlbums } = useRetry(albumQuery.refetch);

    const entities = useMemo(() => {
        const out: Record<string, Album | AlbumArtist | Song> = {};
        for (const a of search.data?.albumArtists ?? []) out[`artist:${a.id}`] = a;
        for (const a of search.data?.albums ?? []) out[`album:${a.id}`] = a;
        for (const s of search.data?.songs ?? []) out[`song:${s.id}`] = s;
        return out;
    }, [search.data]);

    const library = useMemo<LibraryHalf>(() => {
        if (!enabled || typed === '') return { state: 'idle' };
        if (search.isError && !search.data) return { state: 'failed' };
        if (!search.data) return { state: 'looking' };
        const hits: LibraryHits = {
            albums: search.data.albums.map(albumRow),
            artists: search.data.albumArtists.map(artistRow),
            playlists: libraryPlaylistHits(playlists.data?.items ?? [], typed, caps.playlists),
            songs: search.data.songs.map(songRow),
        };
        return { items: hits, state: 'done' };
    }, [caps.playlists, enabled, playlists.data, search.data, search.isError, typed]);

    // Each answer is dropped unless it was asked for what is typed now.
    const outsideArtists = useMemo<Half<LbBotArtistCandidate>>(
        () =>
            outsideHalf({
                answer: {
                    data: artistQuery.data,
                    isError: artistQuery.isError,
                    retrying: retryingArtists,
                },
                on: outsideOn,
                outsideTerm,
                typed,
                wants: wantsOutside,
            }),
        [
            artistQuery.data,
            artistQuery.isError,
            outsideOn,
            outsideTerm,
            retryingArtists,
            typed,
            wantsOutside,
        ],
    );

    const outsideAlbums = useMemo<Half<LbBotAlbumCandidate>>(
        () =>
            outsideHalf({
                answer: {
                    data: albumQuery.data,
                    isError: albumQuery.isError,
                    retrying: retryingAlbums,
                },
                on: outsideOn,
                outsideTerm,
                typed,
                wants: wantsOutside,
            }),
        [
            albumQuery.data,
            albumQuery.isError,
            outsideOn,
            outsideTerm,
            retryingAlbums,
            typed,
            wantsOutside,
        ],
    );

    const outside = useMemo<OutsideHalves>(() => {
        const albumRgids = new Set<string>();
        const artists = new Map<string, string>();
        const shownArtistIds = new Set<string>();
        if (library.state === 'done') {
            for (const a of library.items.albums) if (a.rgid) albumRgids.add(a.rgid);
            // All the artists the library answered (IDENTITY_CAP), not only the drawn ones.
            library.items.artists.forEach((a, i) => {
                artists.set(artistKey({ mbid: a.mbid, name: a.title }), a.id);
                if (i < caps.artists) shownArtistIds.add(a.id);
            });
        }
        return outsideRows(
            outsideArtists,
            outsideAlbums,
            { albumRgids, artists, shownArtistIds },
            caps,
        );
    }, [caps, library, outsideAlbums, outsideArtists]);

    const retrying = useMemo(
        () => ({ albums: retryingAlbums, artists: retryingArtists }),
        [retryingAlbums, retryingArtists],
    );

    return {
        entities,
        library,
        outside,
        outsideAlbums,
        outsideArtists,
        retryAlbums,
        retryArtists,
        retrying,
    };
};
