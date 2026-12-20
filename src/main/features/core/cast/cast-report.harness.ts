import assert from 'node:assert/strict';
import test from 'node:test';

import { castReportFrame } from './cast-report.ts';

/**
 * B-391, the cast bridge's half: `node --test src/main/features/core/cast/cast-report.harness.ts`
 */

const base = { index: 3, isPlaying: true, positionMs: 1200 };

test('the report at the index the bridge advanced to carries end, and repeats it', () => {
    const move = { cause: 'end' as const, index: 3 };
    assert.equal(castReportFrame({ ...base, move }).moveCause, 'end');
    assert.equal(castReportFrame({ ...base, move }, { isPlaying: false }).moveCause, 'end');
});

test('a failed load that led to the skip says error', () => {
    assert.equal(
        castReportFrame({ ...base, move: { cause: 'error', index: 3 } }).moveCause,
        'error',
    );
});

test('a cause bound to another index, or none, sends none', () => {
    assert.equal(
        'moveCause' in castReportFrame({ ...base, move: { cause: 'end', index: 2 } }),
        false,
    );
    assert.equal('moveCause' in castReportFrame(base), false);
});

test('ended: true is the whole queue finishing and carries no cause', () => {
    const frame = castReportFrame({ ...base, move: { cause: 'end', index: 3 } }, { ended: true });
    assert.equal('moveCause' in frame, false);
    assert.equal(frame.ended, true);
    assert.equal(frame.t, 'report');
});
