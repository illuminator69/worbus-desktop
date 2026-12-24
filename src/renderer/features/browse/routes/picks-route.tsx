import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';

import { FeedAway, FeedFailed, FeedGrid } from '/@/renderer/features/browse/components/feed-grid';
import { GenreChips } from '/@/renderer/features/browse/components/genre-chips';
import { feedState, feedTiles } from '/@/renderer/features/browse/model/feed';
import { useDiscoverGenre } from '/@/renderer/features/discover/discover-genre.store';
import {
    useLbBotAvailable,
    useLbBotDeezerEditorial,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { useServerAway } from '/@/renderer/features/lbbot/hooks/use-server-away';
import { ForkListPage } from '/@/renderer/features/shared/components/fork-list-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { useRetry } from '/@/renderer/features/shared/hooks/use-retry';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Text } from '/@/shared/components/text/text';

const PicksRoute = () => {
    const { t } = useTranslation();
    const genre = useDiscoverGenre();
    const available = useLbBotAvailable();
    const away = useServerAway();
    const { data, isError, isLoading, isPlaceholderData, refetch } = useLbBotDeezerEditorial(
        50,
        genre,
    );
    const { retry, retrying } = useRetry(refetch);
    const tiles = feedTiles(data?.albums ?? [], 'editorial');
    const state = feedState({
        away: !available,
        connecting: away === null,
        data,
        isError,
        isLoading,
        isPlaceholderData,
        retrying,
        tiles: tiles.length,
    });

    return (
        <ForkListPage filters={<GenreChips />}>
            <Text isMuted size="sm">
                {t('naviConnect.browse.picksLine')}
            </Text>
            {state === 'loading' ? (
                <Spinner container />
            ) : state === 'away' ? (
                <FeedAway away={away} />
            ) : state === 'failed' ? (
                <FeedFailed onRetry={retry} />
            ) : state === 'empty' ? (
                <Text isMuted>{t('naviConnect.browse.feedEmptyGenre')}</Text>
            ) : (
                <FeedGrid dimmed={isPlaceholderData} tiles={tiles} />
            )}
        </ForkListPage>
    );
};

const PicksRouteWithBoundary = () => (
    <PageErrorBoundary>
        <Suspense fallback={<Spinner container />}>
            <PicksRoute />
        </Suspense>
    </PageErrorBoundary>
);

export default PicksRouteWithBoundary;
