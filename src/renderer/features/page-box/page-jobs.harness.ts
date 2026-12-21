import assert from 'node:assert/strict';
import test from 'node:test';

import { createPageJobs } from './page-jobs.ts';

/**
 * Jobs that outlive the component that started them.
 *
 *     node --test src/renderer/features/page-box/page-jobs.harness.ts
 */

const job = (rowId: string, ended = false) => ({
    ended,
    kind: 'apply' as const,
    rowId,
    state: null as null | string,
});

test('one_runner_per_row_id_whatever_page_it_is_under (Q-067 b)', () => {
    const jobs = createPageJobs<'apply', string>();
    assert.equal(jobs.begin('a1', job('r1')), true);
    assert.equal(jobs.begin('a1', job('r1')), false);
    assert.equal(jobs.begin('a2', job('r1')), false);
    assert.equal(jobs.get('a2'), null);
    // Another row is another job.
    assert.equal(jobs.begin('a2', job('r2')), true);
});

test('a_row_whose_job_ended_can_be_followed_again', () => {
    const jobs = createPageJobs<'apply', string>();
    jobs.begin('a1', job('r1'));
    jobs.update('r1', 'done', true);
    assert.equal(jobs.begin('a1', job('r1')), true);
    assert.equal(jobs.get('a1')?.ended, false);
});

test('an_update_reaches_the_job_by_its_row_after_a_move', () => {
    const jobs = createPageJobs<'apply', string>();
    jobs.begin('a1', job('r1'));
    jobs.move('a1', 'a2');
    assert.equal(jobs.get('a1'), null);
    jobs.update('r1', 'done', true);
    assert.deepEqual(jobs.get('a2'), { ended: true, kind: 'apply', rowId: 'r1', state: 'done' });
    // A row nobody follows changes nothing.
    jobs.update('r9', 'x', false);
    assert.equal(jobs.get('a2')?.state, 'done');
});

test('clear_drops_it_and_listeners_hear_each_change', () => {
    const jobs = createPageJobs<'apply', string>();
    let heard = 0;
    const leave = jobs.subscribe(() => void (heard += 1));
    jobs.begin('a1', job('r1'));
    const held = jobs.get('a1');
    // The same object until something changes: React reads it as a snapshot.
    assert.equal(jobs.get('a1'), held);
    jobs.update('r1', 'going', false);
    assert.notEqual(jobs.get('a1'), held);
    jobs.clear('a1');
    assert.equal(jobs.get('a1'), null);
    assert.equal(heard, 3);
    jobs.clear('a1');
    assert.equal(heard, 3);
    leave();
    jobs.begin('a1', job('r1'));
    assert.equal(heard, 3);
});
