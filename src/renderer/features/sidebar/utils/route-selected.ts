/**
 * Whether the current address selects a row that lists routes (the Library row). The genres page
 * opened from Browse (`?from=browse`) belongs to Browse, so Library does not claim it.
 */
export const routeSelected = (
    selectedRoutes: readonly string[],
    path: string,
    search: string,
): boolean => {
    if (path === '/library/genres' && new URLSearchParams(search).get('from') === 'browse') {
        return false;
    }
    return selectedRoutes.includes(path);
};
