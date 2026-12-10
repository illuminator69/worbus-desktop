import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

import { ListContext } from '/@/renderer/context/list-context';
import { BrowseTiles } from '/@/renderer/features/browse/components/browse-tiles';
import { GenreListContent } from '/@/renderer/features/genres/components/genre-list-content';
import { GenreListHeader } from '/@/renderer/features/genres/components/genre-list-header';
import { AnimatedPage } from '/@/renderer/features/shared/components/animated-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { ItemListKey } from '/@/shared/types/types';

const GenreListRoute = () => {
    const pageKey = ItemListKey.GENRE;

    const fromBrowse = useSearchParams()[0].get('from') === 'browse';
    const [itemCount, setItemCount] = useState<number | undefined>(undefined);

    const providerValue = useMemo(() => {
        return {
            id: undefined,
            itemCount,
            pageKey,
            setItemCount,
        };
    }, [itemCount, pageKey, setItemCount]);

    return (
        <AnimatedPage>
            <ListContext.Provider value={providerValue}>
                {fromBrowse && (
                    <div style={{ padding: '12px 24px 0' }}>
                        <BrowseTiles current="genres" />
                    </div>
                )}
                <GenreListHeader />
                <GenreListContent />
            </ListContext.Provider>
        </AnimatedPage>
    );
};

const GenreListRouteWithBoundary = () => {
    return (
        <PageErrorBoundary>
            <GenreListRoute />
        </PageErrorBoundary>
    );
};

export default GenreListRouteWithBoundary;
