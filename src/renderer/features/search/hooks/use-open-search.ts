import { useCallback } from 'react';
import { createSearchParams, useLocation, useNavigate } from 'react-router';

import { focusSearchField } from '/@/renderer/features/search/model/search-focus';
import { AppRoute } from '/@/renderer/router/routes';

/**
 * Open the full search page with its field focused (Ctrl K, the menu's Search…). On the page already,
 * it only focuses the field and keeps the text.
 */
export const useOpenSearch = () => {
    const navigate = useNavigate();
    const { pathname } = useLocation();

    return useCallback(
        (query?: string) => {
            if (pathname !== AppRoute.SEARCH_ALL || query !== undefined) {
                navigate({
                    pathname: AppRoute.SEARCH_ALL,
                    search: query ? createSearchParams({ query }).toString() : '',
                });
            }
            window.setTimeout(focusSearchField, 0);
        },
        [navigate, pathname],
    );
};
