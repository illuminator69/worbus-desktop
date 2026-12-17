import assert from 'node:assert/strict';
import test from 'node:test';

import { downloadAnswer } from './download-answer.ts';

/**
 * B-650 / S-161 (contract C-1, C-8): main's reading of `POST /lb/album/download`'s answer. The
 * `overruleNames` echo is read as `allFiles`' is: absent stays undefined (an older lb-bot, or a hub
 * that dropped the key), never false; and a 409 `force_stale` keeps lb-bot's sentence.
 *
 *     node --test src/main/features/core/lbbot/download-answer.harness.ts
 */

const ok = (data: Record<string, unknown>) => ({ data, error: '', ok: true, status: 200 });

test('the echo true is read', () => {
    const answer = downloadAnswer(
        ok({ existing: false, ok: true, overruleNames: true, resolved: { release_mbid: 'rel' } }),
    );
    assert.equal(answer.ok, true);
    assert.equal(answer.overruleNames, true);
    assert.equal(answer.releaseMbid, 'rel');
});

test('existing with the echo false is read as false, existing', () => {
    const answer = downloadAnswer(ok({ existing: true, ok: true, overruleNames: false }));
    assert.equal(answer.existing, true);
    assert.equal(answer.overruleNames, false);
});

test('an answer without the echo leaves it undefined', () => {
    const answer = downloadAnswer(ok({ existing: false, ok: true }));
    assert.equal('overruleNames' in answer, false);
    assert.equal(downloadAnswer(ok({ ok: true, overruleNames: 'true' })).overruleNames, undefined);
});

test("a 409 force_stale keeps its code and lb-bot's sentence", () => {
    const sentence = 'That source is no longer on record. Search again and pick it.';
    const answer = downloadAnswer({
        code: 'force_stale',
        data: null,
        error: sentence,
        ok: false,
        status: 409,
    });
    assert.equal(answer.ok, false);
    assert.equal(answer.code, 'force_stale');
    assert.equal(answer.error, sentence);
    assert.equal(answer.status, 409);
    assert.equal('overruleNames' in answer, false);
});

test('allFiles keeps its own echo beside it', () => {
    const answer = downloadAnswer(ok({ allFiles: true, ok: true, overruleNames: true }));
    assert.equal(answer.allFiles, true);
    assert.equal(answer.overruleNames, true);
});

test('a 200 carrying ok false is a refusal in its own words', () => {
    const answer = downloadAnswer(ok({ error: 'No.', ok: false }));
    assert.equal(answer.ok, false);
    assert.equal(answer.error, 'No.');
});
