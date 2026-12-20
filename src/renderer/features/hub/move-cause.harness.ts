import assert from 'node:assert/strict';
import test from 'node:test';

import { createMoveCauseTracker, NOTE_TTL_MS, withMoveCause } from './move-cause.ts';

/**
 * B-391 (contract C3): reports say why the player moved.
 *
 *     node --test src/renderer/features/hub/move-cause.harness.ts
 */

test('a noted cause belongs to the index it was bound to, and to no other', () => {
    const t = createMoveCauseTracker();
    t.note('error');
    t.moved(4);
    assert.equal(t.causeFor(4), 'error');
    assert.equal(t.causeFor(5), undefined);
    t.moved(5);
    assert.equal(t.causeFor(5), undefined);
    assert.equal(t.causeFor(4), undefined);
});

test('the last word before the change wins', () => {
    const t = createMoveCauseTracker();
    t.note('end');
    t.note('user');
    t.moved(2);
    assert.equal(t.causeFor(2), 'user');
});

test('a move the hub ordered carries no cause, whatever a store action noted', () => {
    const t = createMoveCauseTracker();
    t.ordered();
    t.note('user'); // the directive goes through the same store action a tap uses
    t.moved(3);
    assert.equal(t.causeFor(3), undefined);
    t.note('user');
    t.moved(4);
    assert.equal(t.causeFor(4), 'user');
});

test('an order that moved nothing is settled, so the next user move is heard', () => {
    const t = createMoveCauseTracker();
    t.ordered(); // do:jump to the row already playing
    t.settle();
    t.note('user');
    t.moved(1);
    assert.equal(t.causeFor(1), 'user');
});

test('a report between note and moved carries no cause of the move to come (review focus 2)', () => {
    const t = createMoveCauseTracker();
    assert.equal(t.causeFor(3), undefined);
    t.moved(3);
    t.note('user');
    t.note('end');
    // the report is still at index 3, which was not reached by 'end'
    assert.equal(t.causeFor(3), undefined);
    t.moved(4);
    assert.equal(t.causeFor(3), undefined);
    assert.equal(t.causeFor(4), 'end');
    // and a bound cause stays on its own index while a later note waits
    t.note('error');
    assert.equal(t.causeFor(4), 'end');
});

test('a note nothing followed goes stale instead of explaining a later change', () => {
    let at = 1000;
    const t = createMoveCauseTracker(() => at);
    t.note('user'); // Next at the end of the queue moved nothing
    at += NOTE_TTL_MS + 1;
    t.moved(7); // a queue edit shifted the playing row
    assert.equal(t.causeFor(7), undefined);
});

test('the report builder: a hub jump has no cause, then a user Next says user', () => {
    const t = createMoveCauseTracker();
    const sent: Record<string, unknown>[] = [];
    const hub = { send: (m: Record<string, unknown>) => sent.push(m) };
    let index = 0;
    const report = (overrides?: Record<string, unknown>) =>
        hub.send(
            withMoveCause({ index, isPlaying: true, positionMs: 0, t: 'report' }, t, overrides),
        );
    // do:jump 5: ordered() before the player call, which notes 'user' like any tap
    t.ordered();
    t.note('user');
    index = 5;
    t.moved(5);
    t.settle();
    report();
    assert.equal('moveCause' in sent[0], false);
    // the user presses Next
    t.note('user');
    index = 6;
    t.moved(6);
    report();
    assert.equal(sent[1].moveCause, 'user');
    // sticky on a repeat at the same index, gone after the index changes
    report();
    assert.equal(sent[2].moveCause, 'user');
    t.moved(7);
    index = 7;
    report();
    assert.equal('moveCause' in sent[3], false);
});

test('ended: true is the whole queue finishing and carries no cause', () => {
    const t = createMoveCauseTracker();
    t.note('end');
    t.moved(9);
    const frame = withMoveCause({ index: 9, t: 'report' }, t, { ended: true });
    assert.equal('moveCause' in frame, false);
    assert.equal(frame.ended, true);
});

// Review M-1: a queue replace inside a note's 3 s window must not bind the stale cause.
test('a replaced queue drops a pending note, so the new queue starts with no cause', () => {
    const t = createMoveCauseTracker();
    t.note('user'); // Next at the end of the queue moved nothing
    t.drop(); // setQueue replaced the queue
    t.moved(0);
    assert.equal(t.causeFor(0), undefined);
    t.note('user');
    t.moved(1);
    assert.equal(t.causeFor(1), 'user');
});

test('dropping a note leaves an order the hub gave in place', () => {
    const t = createMoveCauseTracker();
    t.ordered();
    t.drop();
    t.note('user');
    t.moved(2);
    assert.equal(t.causeFor(2), undefined);
});
