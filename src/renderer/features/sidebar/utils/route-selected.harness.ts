import assert from 'node:assert/strict';
import test from 'node:test';

import { BROWSE_ROUTES, isBrowsePath, routeSelected, sidebarLinkTarget } from './route-selected.ts';

const routes = ['/library', '/library/genres'];

test('libraryClaimsGenresOrdinarily', () => {
    assert.equal(routeSelected(routes, '/library/genres', ''), true);
});

test('libraryDoesNotClaimGenresFromBrowse', () => {
    assert.equal(routeSelected(routes, '/library/genres', '?from=browse'), false);
    assert.equal(routeSelected(routes, '/library', '?from=browse'), true);
});

test('a link to the page already open keeps its search, another page does not', () => {
    const here = { pathname: '/listening', search: '?tab=history&period=2026' };
    assert.deepEqual(sidebarLinkTarget('/listening', here), {
        pathname: '/listening',
        search: '?tab=history&period=2026',
    });
    assert.equal(sidebarLinkTarget('/downloads', here), '/downloads');
    assert.equal(
        sidebarLinkTarget('/listening', { pathname: '/listening', search: '' }),
        '/listening',
    );
    assert.equal(
        sidebarLinkTarget('/library', { pathname: '/library', search: '?x=1' }, ['/library']),
        '/library',
    );
});

test('browseIsSelectedOnEachOfItsPagesAndNowhereElse', () => {
    for (const path of [
        '/browse',
        '/browse/charts',
        '/browse/genres',
        '/browse/picks',
        '/explore',
        '/fresh',
        '/fresh/following',
        '/fresh/',
    ]) {
        assert.equal(isBrowsePath(path, ''), true, path);
        assert.equal(routeSelected(routes, path, ''), false, path);
    }
    for (const path of ['/', '/library', '/library/genres', '/mixes', '/downloads']) {
        assert.equal(isBrowsePath(path, ''), false, path);
    }
});

test('aGenreListOpenedFromBrowseIsBrowse', () => {
    // One rule: the search field's compass and the sidebar's row ask the same question.
    assert.equal(isBrowsePath('/library/genres', '?from=browse'), true);
    assert.equal(routeSelected(BROWSE_ROUTES, '/library/genres', '?from=browse'), true);
    assert.equal(isBrowsePath('/library', '?from=browse'), false);
});
