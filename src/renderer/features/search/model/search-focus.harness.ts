import assert from 'node:assert/strict';
import test from 'node:test';

import { openAfterRoute } from './search-focus.ts';

/**
 * B-588: the quick panel's open flag follows the route, not where focus is. A route change by a
 * script, a link or the keyboard closes it whatever holds focus; the same route leaves it as it is.
 *
 *     node --test src/renderer/features/search/model/search-focus.harness.ts
 */

test('a_route_change_closes_the_panel_whatever_holds_focus', () => {
    assert.equal(openAfterRoute(true, '/albums', '/artists'), false);
    assert.equal(openAfterRoute(true, '/', '/browse'), false);
});

test('the_same_route_leaves_the_flag_as_it_is', () => {
    assert.equal(openAfterRoute(true, '/albums', '/albums'), true);
    assert.equal(openAfterRoute(false, '/albums', '/albums'), false);
    assert.equal(openAfterRoute(false, '/albums', '/artists'), false);
});
