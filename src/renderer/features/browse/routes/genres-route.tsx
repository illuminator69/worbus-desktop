import { Suspense } from 'react';

import { GenreTiles } from '/@/renderer/features/browse/components/genre-tiles';
import { ForkListPage } from '/@/renderer/features/shared/components/fork-list-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { Spinner } from '/@/shared/components/spinner/spinner';

/** `/browse/genres`: the library's genres, all of them; a tile opens the existing genre detail page. */
const GenresRoute = () => (
    <ForkListPage>
        <GenreTiles />
    </ForkListPage>
);

const GenresRouteWithBoundary = () => (
    <PageErrorBoundary>
        <Suspense fallback={<Spinner container />}>
            <GenresRoute />
        </Suspense>
    </PageErrorBoundary>
);

export default GenresRouteWithBoundary;
