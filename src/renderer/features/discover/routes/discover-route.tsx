import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';

import { StackCards, StackSkeleton } from '../components/stack-cards';
import { WeeklyPlaylistsRow } from '../components/weekly-playlists-row';
import { useDiscoverStack } from '../use-discover-stack';

import { BrowseTiles } from '/@/renderer/features/browse/components/browse-tiles';
import { ForkListPage } from '/@/renderer/features/shared/components/fork-list-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Text } from '/@/shared/components/text/text';

/**
 * Discover: one stack of music the library does not hold, each card saying why it is here
 * (`model/discover-stack.ts`). The rows this page used to be are Home's and the Browse hub's; Search
 * by sound moved to search; the ListenBrainz chart is a switch on the Charts page.
 */
const DiscoverRoute = () => {
    const { t } = useTranslation();
    const { entries, loading } = useDiscoverStack(20);

    return (
        <ForkListPage
            above={<BrowseTiles current="discover" />}
            title={t('naviConnect.browse.discover')}
        >
            <Text isMuted size="sm">
                {t('naviConnect.browse.discoverLine')}
            </Text>
            <WeeklyPlaylistsRow title={t('naviConnect.browse.weeklyPlaylists')} />
            {loading ? (
                <StackSkeleton />
            ) : entries.length === 0 ? (
                <Text isMuted>{t('naviConnect.browse.discoverEmpty')}</Text>
            ) : (
                <StackCards entries={entries} />
            )}
        </ForkListPage>
    );
};

const DiscoverRouteWithBoundary = () => (
    <PageErrorBoundary>
        <Suspense fallback={<Spinner container />}>
            <DiscoverRoute />
        </Suspense>
    </PageErrorBoundary>
);

export default DiscoverRouteWithBoundary;
