import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { generatePath, useNavigate, useSearchParams } from 'react-router';

import { api } from '/@/renderer/api';
import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import { useNativeScrollPersist } from '/@/renderer/components/native-scroll-area/use-native-scroll-persist';
import { fetchClapSearch } from '/@/renderer/features/player/auto-dj/audio-muse-source';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { markNextQueueSource } from '/@/renderer/features/player/utils/saved-queue-source';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { useLibraryContextMenu } from '/@/renderer/features/shared/hooks/use-library-context-menu';
import { AppRoute } from '/@/renderer/router/routes';
import { useAudioMuseSettings, useCurrentServerId } from '/@/renderer/store';
import { Button } from '/@/shared/components/button/button';
import { Skeleton } from '/@/shared/components/skeleton/skeleton';
import { Text } from '/@/shared/components/text/text';
import { LibraryItem, type Song } from '/@/shared/types/domain-types';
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
    const openMenu = useLibraryContextMenu();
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
    const songs = results.data ?? [];

    const queue = (type: Play.LAST | Play.NOW) => {
        if (songs.length === 0 || queuing) return;
        setQueuing(true);
        // I-040: a search result is a plain queue named after the search.
        if (type === Play.NOW) markNextQueueSource('manual', `Search: ${query}`);
        player.addToQueueByData(songs, type);
        setQueuing(false);
    };

    return (
        <AnimatedPage>
            <NativeScrollArea noHeader ref={scrollAreaRef}>
                <div
                    style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 12,
                        padding: '12px 24px 48px',
                    }}
                >
                    <Text fw={700} size="xl">
                        {t('naviConnect.search.soundTitle')}
                    </Text>
                    <div style={{ alignItems: 'center', display: 'flex', gap: 12 }}>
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
                        <div style={{ flex: 1 }} />
                        <Button
                            disabled={songs.length === 0 || queuing}
                            onClick={() => queue(Play.NOW)}
                            variant="filled"
                        >
                            {t('naviConnect.search.soundPlay')}
                        </Button>
                        <Button
                            disabled={songs.length === 0 || queuing}
                            onClick={() => queue(Play.LAST)}
                            variant="default"
                        >
                            {t('naviConnect.search.soundAddToQueue')}
                        </Button>
                    </div>
                    {results.isLoading ? (
                        Array.from({ length: 8 }, (_, i) => <Skeleton height={52} key={i} />)
                    ) : songs.length === 0 ? (
                        <Text isMuted>{t('naviConnect.search.soundNone')}</Text>
                    ) : (
                        songs.map((song) => (
                            <div
                                key={song.id}
                                onClick={() =>
                                    song.albumId &&
                                    navigate(
                                        generatePath(AppRoute.LIBRARY_ALBUMS_DETAIL, {
                                            albumId: song.albumId,
                                        }),
                                    )
                                }
                                onContextMenu={(e) =>
                                    void openMenu(e, { id: song.id, kind: 'song' })
                                }
                                onDoubleClick={() =>
                                    player.addToQueueByData([song], Play.NOW, song.id)
                                }
                                style={{
                                    alignItems: 'center',
                                    cursor: 'pointer',
                                    display: 'grid',
                                    gap: 12,
                                    gridTemplateColumns: '44px minmax(0,1fr)',
                                    height: 52,
                                }}
                            >
                                <ItemImage
                                    height={44}
                                    id={song.imageId}
                                    itemType={LibraryItem.SONG}
                                    src={song.imageUrl}
                                    type="table"
                                    width={44}
                                />
                                <div style={{ minWidth: 0 }}>
                                    <Text overflow="hidden">{song.name}</Text>
                                    <Text isMuted overflow="hidden" size="sm">
                                        {[song.artists.map((a) => a.name).join(', '), song.album]
                                            .filter(Boolean)
                                            .join(' · ')}
                                    </Text>
                                </div>
                            </div>
                        ))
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
