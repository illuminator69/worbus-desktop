import { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import { BrowseTiles } from '/@/renderer/features/browse/components/browse-tiles';
import { FeedFailed, FeedGrid } from '/@/renderer/features/browse/components/feed-grid';
import { GenreChips } from '/@/renderer/features/browse/components/genre-chips';
import { useBrowseCaps } from '/@/renderer/features/browse/hooks/use-browse-caps';
import { feedState, feedTiles, lbChartTiles } from '/@/renderer/features/browse/model/feed';
import { useDiscoverGenre } from '/@/renderer/features/discover/discover-genre.store';
import {
    useLbBotDeezerChart,
    useLbBotListenBrainzChart,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { ForkListPage } from '/@/renderer/features/shared/components/fork-list-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Text } from '/@/shared/components/text/text';

type Source = 'deezer' | 'listenbrainz';

const ChartsRoute = () => {
    const { t } = useTranslation();
    const caps = useBrowseCaps();
    const [params, setParams] = useSearchParams();
    const both = caps.chart && caps.lbChart;
    // One source when only one is served; the address picks when both are.
    const asked: Source = params.get('source') === 'listenbrainz' ? 'listenbrainz' : 'deezer';
    const source: Source = both ? asked : caps.lbChart && !caps.chart ? 'listenbrainz' : 'deezer';
    const genre = useDiscoverGenre();

    const deezer = useLbBotDeezerChart(50, genre);
    const lb = useLbBotListenBrainzChart('week', 50);
    const isLb = source === 'listenbrainz';

    const tiles = isLb
        ? lbChartTiles({ albums: lb.data?.albums ?? [] })
        : feedTiles(deezer.data?.albums ?? [], 'chart');
    const active = isLb ? lb : deezer;
    const stale = !isLb && deezer.isPlaceholderData;
    const state = feedState({
        data: active.data,
        isError: active.isError,
        isLoading: active.isLoading,
        isPlaceholderData: stale,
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

    const filters = (
        <Group gap="md" wrap="wrap">
            {both && (
                <Group aria-label={t('naviConnect.browse.sourceLabel')} gap="xs" role="group">
                    {(['deezer', 'listenbrainz'] as const).map((s) => (
                        <Button
                            aria-pressed={s === source}
                            key={s}
                            onClick={() => pick(s)}
                            size="compact-sm"
                            variant={s === source ? 'filled' : 'subtle'}
                        >
                            {s === 'deezer'
                                ? t('naviConnect.browse.chartsDeezer')
                                : t('naviConnect.browse.chartsListenBrainz')}
                        </Button>
                    ))}
                </Group>
            )}
            {!isLb && <GenreChips />}
        </Group>
    );

    return (
        <ForkListPage
            above={<BrowseTiles current="charts" />}
            filters={both || !isLb ? filters : undefined}
            title={t('naviConnect.browse.charts')}
        >
            <Text isMuted size="sm">
                {isLb
                    ? t('naviConnect.browse.chartsListenBrainzLine')
                    : t('naviConnect.browse.chartsDeezerLine')}
            </Text>
            {state === 'loading' ? (
                <Spinner container />
            ) : state === 'failed' ? (
                <FeedFailed onRetry={() => void active.refetch()} />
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
