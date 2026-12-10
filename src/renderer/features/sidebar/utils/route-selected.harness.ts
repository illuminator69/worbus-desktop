import assert from 'node:assert/strict';
import test from 'node:test';

import { routeSelected } from './route-selected.ts';

const routes = ['/library', '/library/genres'];

test('libraryClaimsGenresOrdinarily', () => {
    assert.equal(routeSelected(routes, '/library/genres', ''), true);
});

test('libraryDoesNotClaimGenresFromBrowse', () => {
    assert.equal(routeSelected(routes, '/library/genres', '?from=browse'), false);
    assert.equal(routeSelected(routes, '/library', '?from=browse'), true);
});
