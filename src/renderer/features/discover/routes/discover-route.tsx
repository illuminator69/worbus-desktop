import { Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { StackCards, StackSkeleton } from '../components/stack-cards';
import { WeeklyPlaylistsRow } from '../components/weekly-playlists-row';
import { useDiscoverStack } from '../use-discover-stack';

import { FeedFailed } from '/@/renderer/features/browse/components/feed-grid';
import { useLbBotAvailable } from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { useServerAway } from '/@/renderer/features/lbbot/hooks/use-server-away';
import { ForkListPage } from '/@/renderer/features/shared/components/fork-list-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { useRetry } from '/@/renderer/features/shared/hooks/use-retry';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Text } from '/@/shared/components/text/text';

/**
 * Discover: one stack of music the library does not hold, each card saying why it is here
 * (`model/discover-stack.ts`). The rows this page used to be are Home's and the Browse hub's; Search
 * by sound moved to search; the ListenBrainz chart is a switch on the Charts page.
 */
const DiscoverRoute = () => {
    const { t } = useTranslation();
    const { answered, entries, loading: reading, refetch } = useDiscoverStack(20);
    const available = useLbBotAvailable();
    const away = useServerAway();
    const connecting = !available && away === null;
    const loading = reading || (connecting && entries.length === 0);
    const { retry, retrying } = useRetry(refetch);
    // Cards that replace the skeleton arrive; cards the cache already held are the page's own arrival.
    const [bornLoading] = useState(loading);

    return (
        <ForkListPage>
            <Text isMuted size="sm">
                {t('naviConnect.browse.discoverLine')}
            </Text>
            <WeeklyPlaylistsRow title={t('naviConnect.browse.weeklyPlaylists')} />
            {loading || retrying ? (
                <StackSkeleton />
            ) : entries.length > 0 ? (
                <StackCards arrive={bornLoading} entries={entries} />
            ) : !available ? (
                <Text isMuted>{t('naviConnect.browse.discoverAway', { away })}</Text>
            ) : answered ? (
                <Text isMuted>{t('naviConnect.browse.discoverEmpty')}</Text>
            ) : (
                <FeedFailed onRetry={retry} />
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
