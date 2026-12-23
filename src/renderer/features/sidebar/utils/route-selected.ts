/** Browse's pages: its own four, Discover, and Fresh with the artists you follow. */
export const BROWSE_ROUTES: readonly string[] = [
    '/browse',
    '/browse/charts',
    '/browse/genres',
    '/browse/picks',
    '/explore',
    '/fresh',
    '/fresh/following',
];

/**
 * Whether the current address selects a row that lists routes (the Library row, the Browse row). The
 * genres page opened from Browse (`?from=browse`) belongs to Browse, so Library does not claim it.
 */
export const routeSelected = (
    selectedRoutes: readonly string[],
    path: string,
    search: string,
): boolean => {
    if (path === '/library/genres' && new URLSearchParams(search).get('from') === 'browse') {
        return selectedRoutes.includes('/browse');
    }
    return selectedRoutes.includes(path);
};

/** Whether an address is one of Browse's: the search field's compass, by the sidebar row's rule. */
export const isBrowsePath = (pathname: string, search: string): boolean =>
    routeSelected(
        BROWSE_ROUTES,
        pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname,
        search,
    );

/**
 * B-465 review M-4: a sidebar link to the page already open keeps that page's search params
 * (Listening's tab and range, Activity's chip), so the click stays where you are, as it did when
 * those were component state. A link to another page, or a row that lists several routes, is as given.
 */
export const sidebarLinkTarget = (
    to: string,
    location: { pathname: string; search: string },
    selectedRoutes?: readonly string[],
): string | { pathname: string; search: string } => {
    if (selectedRoutes || to === '') return to;
    const path =
        location.pathname.length > 1 ? location.pathname.replace(/\/+$/, '') : location.pathname;
    return path === to && location.search ? { pathname: to, search: location.search } : to;
};
