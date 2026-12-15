import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';

import styles from './sound-search-route.module.css';

import { api } from '/@/renderer/api';
import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import { useNativeScrollPersist } from '/@/renderer/components/native-scroll-area/use-native-scroll-persist';
import { fetchClapSearch } from '/@/renderer/features/player/auto-dj/audio-muse-source';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { markNextQueueSource } from '/@/renderer/features/player/utils/saved-queue-source';
import { SearchRows } from '/@/renderer/features/search/components/search-groups';
import { searchRowPath } from '/@/renderer/features/search/components/search-row-path';
import { songRow } from '/@/renderer/features/search/hooks/use-search-data';
import { type Group, type Row } from '/@/renderer/features/search/model/search-model';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { AppRoute } from '/@/renderer/router/routes';
import { useAudioMuseSettings, useCurrentServerId } from '/@/renderer/store';
import { Button } from '/@/shared/components/button/button';
import { Skeleton } from '/@/shared/components/skeleton/skeleton';
import { Text } from '/@/shared/components/text/text';
import { type Song } from '/@/shared/types/domain-types';
import { Play } from '/@/shared/types/types';

const CLAP_LIMIT = 100;

// The search returns ids and display fields only; the songs are resolved so they can be queued.
// Order-preserving; ids the server cannot resolve are dropped (as the old window did).
const resolveSongs = async (serverId: string, ids: string[]): Promise<Song[]> => {
    const songs = await Promise.all(
        ids.map((id) =>
            api.controller
                .getSongDetail({ apiClientProps: { serverId }, query: { id } })
                .catch(() => null),
        ),
    );
    return songs.filter((song): song is Song => Boolean(song));
};

const SoundSearchRoute = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const query = (params.get('query') ?? '').trim();
    const player = usePlayer();
    const serverId = useCurrentServerId();
    const audioMuse = useAudioMuseSettings();
    const [queuing, setQueuing] = useState(false);
    const scrollAreaRef = useRef<HTMLDivElement>(null);
    useNativeScrollPersist({ enabled: true, scrollRef: scrollAreaRef });

    const results = useQuery<Song[]>({
        enabled: query !== '',
        queryFn: async () => {
            const found = await fetchClapSearch(audioMuse, query, CLAP_LIMIT);
            return resolveSongs(
                serverId,
                found.map((r) => r.id),
            );
        },
        queryKey: ['sound-search', serverId, query],
        refetchOnWindowFocus: false,
        staleTime: 10 * 60 * 1000,
    });
    const songs = useMemo(() => results.data ?? [], [results.data]);

    const queue = (type: Play.LAST | Play.NOW) => {
        if (songs.length === 0 || queuing) return;
        setQueuing(true);
        // I-040: a search result is a plain queue named after the search.
        if (type === Play.NOW) markNextQueueSource('manual', `Search: ${query}`);
        player.addToQueueByData(songs, type);
        setQueuing(false);
    };

    const group = useMemo<Group>(
        () => ({
            outside: { state: 'idle' },
            owned: songs.map(songRow),
            placeholders: 0,
            type: 'songs',
        }),
        [songs],
    );
    const data = useMemo(
        () => ({
            entities: Object.fromEntries(songs.map((song) => [`song:${song.id}`, song])),
        }),
        [songs],
    );
    const pathFor = useCallback(
        (row: Row) =>
            searchRowPath(row, {
                albumIdOfSong: (id) => songs.find((song) => song.id === id)?.albumId,
                libraryAlbumIdByRgid: () => undefined,
            }),
        [songs],
    );

    return (
        <AnimatedPage>
            <NativeScrollArea noHeader ref={scrollAreaRef}>
                <div className={styles.page}>
                    <Text fw={700} size="xl">
                        {t('naviConnect.search.soundTitle')}
                    </Text>
                    <div className={styles.bar}>
                        <Button
                            onClick={() =>
                                navigate({
                                    pathname: AppRoute.SEARCH_ALL,
                                    search: `?query=${encodeURIComponent(query)}`,
                                })
                            }
                            size="compact-sm"
                            variant="default"
                        >
                            {query}
                        </Button>
                        <Text isMuted size="sm">
                            {t('naviConnect.search.soundPageSub')}
                        </Text>
                        <div className={styles.grow} />
                        {songs.length > 0 && (
                            <>
                                <Button
                                    disabled={queuing}
                                    onClick={() => queue(Play.NOW)}
                                    variant="filled"
                                >
                                    {t('naviConnect.search.soundPlay')}
                                </Button>
                                <Button
                                    disabled={queuing}
                                    onClick={() => queue(Play.LAST)}
                                    variant="default"
                                >
                                    {t('naviConnect.search.soundAddToQueue')}
                                </Button>
                            </>
                        )}
                    </div>
                    {results.isLoading ? (
                        Array.from({ length: 8 }, (_, i) => (
                            <Skeleton className={styles.skeleton} key={i} />
                        ))
                    ) : songs.length === 0 ? (
                        <Text isMuted>
                            {results.isError
                                ? t('naviConnect.search.soundNone')
                                : t('naviConnect.search.soundEmpty', { query })}
                        </Text>
                    ) : (
                        <SearchRows data={data} groups={[group]} pathFor={pathFor} query={query} />
                    )}
                </div>
            </NativeScrollArea>
        </AnimatedPage>
    );
};

const SoundSearchRouteWithBoundary = () => (
    <PageErrorBoundary>
        <SoundSearchRoute />
    </PageErrorBoundary>
);

export default SoundSearchRouteWithBoundary;
