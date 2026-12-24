import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { TOOLS_ASK_MS, toolsAsked, watchTools } from './tools-watch.ts';

/** node --test src/renderer/features/lbbot/tools-watch.harness.ts */

const DOWN = { available: false, routes: ['GET /lb/status'] };
const asked = (patch: Partial<Parameters<typeof toolsAsked>[0]> = {}) =>
    toolsAsked({ connected: true, lbStatus: DOWN, primary: true, ...patch });

const settle = async () => {
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
};

test('asked only while the server is there and its tools are not', () => {
    assert.equal(asked(), true);
    assert.equal(asked({ lbStatus: { ...DOWN, available: true } }), false, 'they answer');
    assert.equal(asked({ lbStatus: { available: false, routes: [] } }), false, 'it has none');
    assert.equal(asked({ lbStatus: null }), false, 'not said yet, or an older server');
    assert.equal(asked({ connected: false }), false, 'the server itself is away');
});

test('not asked for anyone but the primary user: they would be told the tools are too old', () => {
    assert.equal(asked({ primary: false }), false);
});

test('asks every few seconds until stopped, one read at a time', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let asks = 0;
    let answer = () => {};
    const watch = watchTools({
        ask: () => {
            asks += 1;
            return new Promise<void>((resolve) => (answer = resolve));
        },
        shown: () => true,
    });
    t.mock.timers.tick(TOOLS_ASK_MS);
    assert.equal(asks, 1);
    t.mock.timers.tick(TOOLS_ASK_MS * 4);
    watch.look();
    assert.equal(asks, 1, 'a hung read is not joined by another');
    answer();
    await settle();
    t.mock.timers.tick(TOOLS_ASK_MS);
    assert.equal(asks, 2);
    watch.stop();
    answer();
    await settle();
    t.mock.timers.tick(TOOLS_ASK_MS * 4);
    assert.equal(asks, 2, 'stopped with a read in flight');
});

test('a failed read does not end the watch', async (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let asks = 0;
    const watch = watchTools({
        ask: () => {
            asks += 1;
            return Promise.reject(new Error('down'));
        },
        shown: () => true,
    });
    for (let i = 0; i < 3; i += 1) {
        t.mock.timers.tick(TOOLS_ASK_MS);
        await settle();
    }
    assert.equal(asks, 3);
    watch.stop();
});

test('silent out of sight, and asks at once when seen again', (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let asks = 0;
    let shown = false;
    const watch = watchTools({
        ask: () => {
            asks += 1;
            return Promise.resolve();
        },
        shown: () => shown,
    });
    t.mock.timers.tick(TOOLS_ASK_MS * 5);
    assert.equal(asks, 0);
    shown = true;
    watch.look();
    assert.equal(asks, 1);
    watch.stop();
});

test('it is mounted with the connection', () => {
    const hub = readFileSync(new URL('../hub/hooks/use-hub.tsx', import.meta.url), 'utf8');
    assert.match(hub, /^ {4}useToolsWatch\(\);$/m);
});
