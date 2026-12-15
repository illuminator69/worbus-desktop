import { Suspense, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import { useNativeScrollPersist } from '/@/renderer/components/native-scroll-area/use-native-scroll-persist';
import { GenreTiles } from '/@/renderer/features/browse/components/genre-tiles';
import { useBrowseCaps } from '/@/renderer/features/browse/hooks/use-browse-caps';
import {
    browseTiles,
    previewOrder,
    type Tile,
    TILE_PATH,
} from '/@/renderer/features/browse/model/browse-tiles';
import { BrowseRow, RowHeader } from '/@/renderer/features/discover/components/browse-row';
import { FreshRow } from '/@/renderer/features/discover/components/fresh-row';
import { StackCards, StackSkeleton } from '/@/renderer/features/discover/components/stack-cards';
import { useDiscoverStack } from '/@/renderer/features/discover/use-discover-stack';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Stack } from '/@/shared/components/stack/stack';

/** The first six cards of the Discover stack, two columns, under the section header every row wears. */
const DiscoverPreview = ({ seeAllTo }: { seeAllTo: string }) => {
    const { t } = useTranslation();
    const { entries, loading } = useDiscoverStack(6);
    const [bornLoading] = useState(loading);
    if (!loading && entries.length === 0) return null;
    return (
        <Stack gap="xs">
            <RowHeader
                seeAll={{ label: t('naviConnect.browse.seeAll'), to: seeAllTo }}
                subtitle={t('naviConnect.browse.discoverPreviewLine')}
                title={t('naviConnect.browse.discover')}
            />
            {loading ? (
                <StackSkeleton count={6} />
            ) : (
                <StackCards arrive={bornLoading} entries={entries} />
            )}
        </Stack>
    );
};

/** One preview row per tile, drawn by one switch, each under the same header with its See all. */
const PreviewRows = ({ tile }: { tile: Tile }) => {
    const { t } = useTranslation();
    const seeAllTo = TILE_PATH[tile];
    switch (tile) {
        case 'charts':
            return (
                <BrowseRow
                    feed="chart"
                    preview
                    seeAllTo={seeAllTo}
                    title={t('naviConnect.browse.charts')}
                />
            );
        case 'discover':
            return <DiscoverPreview seeAllTo={seeAllTo} />;
        case 'fresh':
            return <FreshRow preview seeAllTo={seeAllTo} title={t('naviConnect.browse.fresh')} />;
        case 'genres':
            return (
                <Stack gap="xs">
                    <RowHeader
                        seeAll={{ label: t('naviConnect.browse.seeAll'), to: seeAllTo }}
                        subtitle={t('naviConnect.browse.genresLine')}
                        title={t('naviConnect.browse.genres')}
                    />
                    <GenreTiles limit={6} />
                </Stack>
            );
        case 'picks':
            return (
                <BrowseRow
                    feed="editorial"
                    preview
                    seeAllTo={seeAllTo}
                    title={t('naviConnect.browse.picks')}
                />
            );
        default:
            return null;
    }
};

const BrowseRoute = () => {
    const caps = useBrowseCaps();
    const tiles = browseTiles(caps);
    const scrollAreaRef = useRef<HTMLDivElement>(null);
    useNativeScrollPersist({ enabled: true, scrollRef: scrollAreaRef });

    return (
        <AnimatedPage>
            <NativeScrollArea noHeader ref={scrollAreaRef}>
                <Stack gap="xl" mb="5rem" pt="xl" px="1.5rem">
                    {previewOrder(tiles).map((tile) => (
                        <PreviewRows key={tile} tile={tile} />
                    ))}
                </Stack>
            </NativeScrollArea>
        </AnimatedPage>
    );
};

const BrowseRouteWithBoundary = () => (
    <PageErrorBoundary>
        <Suspense fallback={<Spinner container />}>
            <BrowseRoute />
        </Suspense>
    </PageErrorBoundary>
);

export default BrowseRouteWithBoundary;
