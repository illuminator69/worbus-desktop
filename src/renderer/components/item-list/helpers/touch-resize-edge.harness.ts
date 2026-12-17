import assert from 'node:assert/strict';
import test from 'node:test';

import { decideEdgeDrag, pickEdge, TOUCH_EDGE_SLOP } from './touch-resize-edge.ts';

/** I-085 T5:  node --test src/renderer/components/item-list/helpers/touch-resize-edge.harness.ts */

const sidebar = {
    axis: 'x' as const,
    id: 'sidebar',
    rect: { bottom: 800, left: 296, right: 300, top: 0 },
};
const column = {
    axis: 'x' as const,
    id: 'col',
    rect: { bottom: 80, left: 500, right: 508, top: 40 },
};

test('a_finger_within_12px_of_the_edge_line_hits_it', () => {
    assert.equal(pickEdge([sidebar], 298 + TOUCH_EDGE_SLOP, 400), 'sidebar');
    assert.equal(pickEdge([sidebar], 298 - TOUCH_EDGE_SLOP, 400), 'sidebar');
});

test('beyond_12px_it_misses', () => {
    assert.equal(pickEdge([sidebar], 298 + TOUCH_EDGE_SLOP + 1, 400), null);
    assert.equal(pickEdge([sidebar], 298 - TOUCH_EDGE_SLOP - 1, 400), null);
});

test('outside_the_edges_length_it_misses', () => {
    assert.equal(pickEdge([column], 504, 39), null);
    assert.equal(pickEdge([column], 504, 81), null);
    assert.equal(pickEdge([column], 504, 60), 'col');
});

test('the_closest_of_two_edges_wins', () => {
    const near = {
        axis: 'x' as const,
        id: 'near',
        rect: { bottom: 80, left: 510, right: 514, top: 40 },
    };
    assert.equal(pickEdge([column, near], 509, 60), 'near');
    assert.equal(pickEdge([column, near], 505, 60), 'col');
});

test('a_horizontal_edge_is_measured_in_y', () => {
    const top = {
        axis: 'y' as const,
        id: 'queue',
        rect: { bottom: 504, left: 900, right: 1400, top: 500 },
    };
    assert.equal(pickEdge([top], 1000, 510), 'queue');
    assert.equal(pickEdge([top], 1000, 520), null);
    assert.equal(pickEdge([top], 800, 502), null);
});

test('a_tap_waits_a_sideways_move_resizes_a_vertical_move_passes_through', () => {
    assert.equal(decideEdgeDrag('x', 0, 0), 'wait');
    assert.equal(decideEdgeDrag('x', 2, 1), 'wait');
    assert.equal(decideEdgeDrag('x', 6, 1), 'resize');
    assert.equal(decideEdgeDrag('x', -6, 2), 'resize');
    assert.equal(decideEdgeDrag('x', 1, 30), 'pass'); // a flick down: the list scrolls
    assert.equal(decideEdgeDrag('y', 1, 30), 'resize');
    assert.equal(decideEdgeDrag('y', 30, 1), 'pass');
});
