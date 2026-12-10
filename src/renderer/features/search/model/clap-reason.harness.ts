import assert from 'node:assert/strict';
import test from 'node:test';

import { type ClapProbe, clapReason, reasonText, soundRowShown } from './clap-reason.ts';

/**
 * Search by sound's one probe (Task D5): the reason it cannot answer, in the board's order, and the
 * row's own rule that it stays hidden until the probe answers and for good when AudioMuse is not set up.
 *
 *     node --test src/renderer/features/search/model/clap-reason.harness.ts
 */

const ok: ClapProbe = {
    analysed: true,
    clapEnabled: true,
    configured: true,
    hubReachable: true,
    upstreamReachable: true,
};

test('notConfiguredHidesRow', () => {
    assert.equal(clapReason({ ...ok, configured: false }), 'not-configured');
    assert.equal(soundRowShown('not-configured'), false);
    assert.equal(soundRowShown(undefined), false);
    assert.equal(soundRowShown('ok'), true);
    assert.equal(soundRowShown('clap-off'), true);
});

test('eachProbeGivesItsReason', () => {
    assert.equal(clapReason({ ...ok, hubReachable: false }), 'hub-unreachable');
    assert.equal(clapReason({ ...ok, upstreamReachable: false }), 'unreachable');
    assert.equal(clapReason({ ...ok, clapEnabled: false }), 'clap-off');
    assert.equal(clapReason({ ...ok, analysed: false }), 'not-analyzed');
    // The order: the hub first, then the server behind it, then the switch, then the analysis.
    assert.equal(
        clapReason({ ...ok, analysed: false, clapEnabled: false, hubReachable: false }),
        'hub-unreachable',
    );
    assert.equal(clapReason({ ...ok, analysed: false, clapEnabled: false }), 'clap-off');
});

test('okWhenAllTrue', () => {
    assert.equal(clapReason(ok), 'ok');
    assert.equal(
        clapReason({ ...ok, clapEnabled: null, hubReachable: null, upstreamReachable: null }),
        'ok',
    );
});

test('reasonTextHasNoDash', () => {
    for (const r of ['clap-off', 'hub-unreachable', 'not-analyzed', 'unreachable'] as const) {
        assert.match(reasonText(r), /^Unavailable: /);
        assert.ok(!reasonText(r).includes('—'));
    }
});
