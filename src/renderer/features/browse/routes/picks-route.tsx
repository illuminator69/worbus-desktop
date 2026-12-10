import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';

import { BrowseTiles } from '/@/renderer/features/browse/components/browse-tiles';
import { FeedGrid } from '/@/renderer/features/browse/components/feed-grid';
import { GenreChips } from '/@/renderer/features/browse/components/genre-chips';
import { feedTiles } from '/@/renderer/features/browse/model/feed';
import { useDiscoverGenre } from '/@/renderer/features/discover/discover-genre.store';
import { useLbBotDeezerEditorial } from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { ForkListPage } from '/@/renderer/features/shared/components/fork-list-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Text } from '/@/shared/components/text/text';

const PicksRoute = () => {
    const { t } = useTranslation();
    const genre = useDiscoverGenre();
    const { data, isLoading, isPlaceholderData } = useLbBotDeezerEditorial(50, genre);
    const tiles = feedTiles(data?.albums ?? [], 'editorial');

    return (
        <ForkListPage
            above={<BrowseTiles current="picks" />}
            filters={<GenreChips />}
            title={t('naviConnect.browse.picks')}
        >
            <Text isMuted size="sm">
                {t('naviConnect.browse.picksLine')}
            </Text>
            {isLoading ? (
                <Spinner container />
            ) : tiles.length === 0 && !isPlaceholderData ? (
                <Text isMuted>{t('naviConnect.browse.picksEmpty')}</Text>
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
