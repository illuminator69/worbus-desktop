import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import styles from './charts-route.module.css';

import { FeedAway, FeedFailed, FeedGrid } from '/@/renderer/features/browse/components/feed-grid';
import { GenreChips } from '/@/renderer/features/browse/components/genre-chips';
import { useBrowseCaps } from '/@/renderer/features/browse/hooks/use-browse-caps';
import { feedState, feedTiles, lbChartTiles } from '/@/renderer/features/browse/model/feed';
import { DiscoverTileSkeleton } from '/@/renderer/features/discover/components/discover-row';
import { useDiscoverGenre } from '/@/renderer/features/discover/discover-genre.store';
import {
    useLbBotAvailable,
    useLbBotDeezerChart,
    useLbBotListenBrainzChart,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { useServerAway } from '/@/renderer/features/lbbot/hooks/use-server-away';
import { ForkCardGrid } from '/@/renderer/features/shared/components/fork-card-grid';
import { ForkListPage } from '/@/renderer/features/shared/components/fork-list-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { useRetry } from '/@/renderer/features/shared/hooks/use-retry';
import { SegmentedControl } from '/@/shared/components/segmented-control/segmented-control';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Text } from '/@/shared/components/text/text';
import { Tooltip } from '/@/shared/components/tooltip/tooltip';

type Source = 'deezer' | 'listenbrainz';

/** The grid's own cells, in the first two rows, until the chart answers: nothing moves when it lands. */
const ChartsSkeleton = () => (
    <ForkCardGrid maxRows={2}>
        {Array.from({ length: 16 }, (_, index) => (
            <DiscoverTileSkeleton key={index} />
        ))}
    </ForkCardGrid>
);

const ChartsRoute = () => {
    const { t } = useTranslation();
    const caps = useBrowseCaps();
    const available = useLbBotAvailable();
    const away = useServerAway();
    const [params, setParams] = useSearchParams();
    const both = caps.chart && caps.lbChart;
    // One source when only one is served; the address picks when both are, or while neither is known.
    const asked: Source = params.get('source') === 'listenbrainz' ? 'listenbrainz' : 'deezer';
    const source: Source =
        both || !available ? asked : caps.lbChart && !caps.chart ? 'listenbrainz' : 'deezer';
    const genre = useDiscoverGenre();

    const deezer = useLbBotDeezerChart(50, genre);
    const lb = useLbBotListenBrainzChart('week', 50);
    const isLb = source === 'listenbrainz';

    const tiles = isLb
        ? lbChartTiles({ albums: lb.data?.albums ?? [] })
        : feedTiles(deezer.data?.albums ?? [], 'chart');
    const active = isLb ? lb : deezer;
    const stale = !isLb && deezer.isPlaceholderData;
    const { retry, retrying } = useRetry(active.refetch);
    const state = feedState({
        away: !available,
        connecting: away === null,
        data: active.data,
        isError: active.isError,
        isLoading: active.isLoading,
        isPlaceholderData: stale,
        retrying,
        tiles: tiles.length,
    });
    const preparing = isLb && lb.data?.ready === false;

    const pick = (next: Source) =>
        setParams(
            (prev) => {
                const out = new URLSearchParams(prev);
                out.set('source', next);
                return out;
            },
            { replace: true },
        );

    const caption = isLb
        ? t('naviConnect.browse.chartsListenBrainzLine')
        : t('naviConnect.browse.chartsDeezerLine');

    // Chips at the left, the source switch at the right; the caption is the switch's tooltip.
    const filters = (
        <div className={styles.band}>
            {!isLb ? <GenreChips /> : <span />}
            {both && (
                <Tooltip label={caption} position="bottom">
                    <SegmentedControl
                        aria-label={t('naviConnect.browse.sourceLabel')}
                        className={styles.source}
                        data={[
                            { label: t('naviConnect.browse.chartsDeezer'), value: 'deezer' },
                            {
                                label: t('naviConnect.browse.chartsListenBrainz'),
                                value: 'listenbrainz',
                            },
                        ]}
                        onChange={(value) => pick(value === 'listenbrainz' ? value : 'deezer')}
                        value={source}
                    />
                </Tooltip>
            )}
        </div>
    );

    return (
        <ForkListPage filters={both || !isLb ? filters : undefined}>
            {state === 'loading' ? (
                <ChartsSkeleton />
            ) : state === 'away' ? (
                <FeedAway away={away} />
            ) : state === 'failed' ? (
                <FeedFailed onRetry={retry} />
            ) : preparing ? (
                <Text isMuted>{t('naviConnect.browse.chartsPreparing')}</Text>
            ) : state === 'empty' ? (
                <Text isMuted>
                    {t(
                        isLb
                            ? 'naviConnect.browse.chartsEmpty'
                            : 'naviConnect.browse.feedEmptyGenre',
                    )}
                </Text>
            ) : (
                <FeedGrid dimmed={stale} tiles={tiles} />
            )}
        </ForkListPage>
    );
};

const ChartsRouteWithBoundary = () => (
    <PageErrorBoundary>
        <Suspense fallback={<Spinner container />}>
            <ChartsRoute />
        </Suspense>
    </PageErrorBoundary>
);

export default ChartsRouteWithBoundary;
