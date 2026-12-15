import { type ReactNode, Suspense, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { NativeScrollArea } from '/@/renderer/components/native-scroll-area/native-scroll-area';
import { useNativeScrollPersist } from '/@/renderer/components/native-scroll-area/use-native-scroll-persist';
import { BrowseTiles, TILE_PATH } from '/@/renderer/features/browse/components/browse-tiles';
import { GenreTiles } from '/@/renderer/features/browse/components/genre-tiles';
import { useBrowseCaps } from '/@/renderer/features/browse/hooks/use-browse-caps';
import {
    browseTiles,
    previewOrder,
    type Tile,
} from '/@/renderer/features/browse/model/browse-tiles';
import { BrowseRow } from '/@/renderer/features/discover/components/browse-row';
import { FreshRow } from '/@/renderer/features/discover/components/fresh-row';
import { StackCards, StackSkeleton } from '/@/renderer/features/discover/components/stack-cards';
import { useDiscoverStack } from '/@/renderer/features/discover/use-discover-stack';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { Group } from '/@/shared/components/group/group';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Stack } from '/@/shared/components/stack/stack';
import { Text } from '/@/shared/components/text/text';

/** The first six cards of the Discover stack, two columns, "Music you don't have yet" beside "See all". */
const DiscoverPreview = ({ seeAll }: { seeAll: ReactNode }) => {
    const { t } = useTranslation();
    const { entries, loading } = useDiscoverStack(6);
    if (!loading && entries.length === 0) return null;
    return (
        <div>
            <Group justify="space-between">
                <Text fw={600}>{t('naviConnect.browse.discover')}</Text>
                <Text isMuted size="sm">
                    {t('naviConnect.browse.discoverPreviewLine')}
                </Text>
            </Group>
            {loading ? <StackSkeleton count={6} /> : <StackCards entries={entries} />}
            {seeAll}
        </div>
    );
};

/**
 * One preview row per tile, drawn by one switch. D6 fills Fresh, Charts and Editors' picks with the
 * rows `/explore` already had; D7 adds Genres and D8 adds Discover.
 */
const PreviewRows = ({ tile }: { tile: Tile }) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const seeAll = (
        <button
            onClick={() => navigate(TILE_PATH[tile])}
            style={{
                background: 'none',
                border: 0,
                color: 'inherit',
                cursor: 'pointer',
                opacity: 0.7,
            }}
            type="button"
        >
            {t('naviConnect.browse.seeAll')} ›
        </button>
    );
    switch (tile) {
        case 'charts':
            return (
                <div>
                    <BrowseRow feed="chart" preview title={t('naviConnect.browse.charts')} />
                    {seeAll}
                </div>
            );
        case 'discover':
            return <DiscoverPreview seeAll={seeAll} />;
        case 'fresh':
            return (
                <div>
                    <FreshRow preview title={t('naviConnect.browse.fresh')} />
                    {seeAll}
                </div>
            );
        case 'genres':
            return (
                <div>
                    <Text fw={600}>{t('naviConnect.browse.genres')}</Text>
                    <GenreTiles limit={6} />
                </div>
            );
        case 'picks':
            return (
                <div>
                    <BrowseRow feed="editorial" preview title={t('naviConnect.browse.picks')} />
                    {seeAll}
                </div>
            );
        default:
            return null;
    }
};

const BrowseRoute = () => {
    const { t } = useTranslation();
    const caps = useBrowseCaps();
    const tiles = browseTiles(caps);
    const scrollAreaRef = useRef<HTMLDivElement>(null);
    useNativeScrollPersist({ enabled: true, scrollRef: scrollAreaRef });

    return (
        <AnimatedPage>
            <NativeScrollArea noHeader ref={scrollAreaRef}>
                <Stack gap="xl" mb="5rem" pt="2rem" px="2rem">
                    <Text fw={700} size="xl">
                        {t('naviConnect.browse.title')}
                    </Text>
                    <BrowseTiles current={null} />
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
