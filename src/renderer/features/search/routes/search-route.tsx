import { Navigate, useLocation, useParams } from 'react-router';

import { SearchPage } from '/@/renderer/features/search/components/search-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { AppRoute } from '/@/renderer/router/routes';

const SearchRoute = () => (
    <PageErrorBoundary>
        <SearchPage />
    </PageErrorBoundary>
);

/** An old `/search/:itemType?query=` link: the same words on the new page, with the matching chip. */
export const LegacySearchRedirect = () => {
    const { itemType = '' } = useParams();
    const { search } = useLocation();
    const params = new URLSearchParams(search);
    const type =
        {
            album: 'albums',
            albumArtist: 'artists',
            artist: 'artists',
            playlist: 'playlists',
            song: 'songs',
        }[itemType] ?? null;
    if (type) params.set('type', type);
    return <Navigate replace to={{ pathname: AppRoute.SEARCH_ALL, search: params.toString() }} />;
};

export default SearchRoute;
