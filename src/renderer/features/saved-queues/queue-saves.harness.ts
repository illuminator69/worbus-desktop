import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createQueueSaves, type QueueSaveServer } from './utils/queue-saves.ts';

const server = (over: Partial<QueueSaveServer> = {}) => {
    const calls: string[] = [];
    const base: QueueSaveServer = {
        add: async (id, songs) => calls.push(`add ${id} ${songs.length}`),
        look: async (id) => {
            calls.push(`look ${id}`);
            return 'empty';
        },
        make: async (name) => {
            calls.push(`make ${name}`);
            return 'p1';
        },
    };
    return { calls, server: { ...base, ...over } };
};
const refuse = async () => {
    throw new Error('no');
};

test('a_save_makes_the_playlist_and_adds_all_songs', async () => {
    const saves = createQueueSaves();
    const { calls, server: s } = server();
    assert.equal(await saves.save('q', 'Mine', ['a', 'b'], s), 2);
    assert.deepEqual(calls, ['make Mine', 'add p1 2']);
    assert.equal(saves.get('q'), null);
});

test('refused_songs_go_into_the_same_playlist_next_time_also_after_a_cancel', async () => {
    const saves = createQueueSaves();
    const failed = await saves.save('q', 'Mine', ['a', 'b'], server({ add: refuse }).server);
    assert.deepEqual(failed, {
        busy: false,
        made: { id: 'p1', songs: ['a', 'b'] },
        name: 'Mine',
        problem: 'no',
    });
    saves.forget('q');
    const { calls, server: s } = server();
    // The queue has moved on; the playlist gets what it was made for.
    assert.equal(await saves.save('q', 'Mine', ['c'], s), 2);
    assert.deepEqual(calls, ['look p1', 'add p1 2']);
});

test('songs_that_did_arrive_are_not_added_twice', async () => {
    const saves = createQueueSaves();
    await saves.save('q', 'Mine', ['a'], server({ add: refuse }).server);
    const { calls, server: s } = server({ look: async () => 'filled' });
    assert.equal(await saves.save('q', 'Mine', ['a'], s), 1);
    assert.deepEqual(calls, []);
});

test('a_playlist_deleted_meanwhile_is_made_again', async () => {
    const saves = createQueueSaves();
    await saves.save('q', 'Mine', ['a'], server({ add: refuse }).server);
    const { calls, server: s } = server({ look: async () => 'gone' });
    assert.equal(await saves.save('q', 'Mine', ['a', 'b'], s), 2);
    assert.deepEqual(calls, ['make Mine', 'add p1 2']);
});

test('asked_twice_at_once_makes_one_playlist', async () => {
    const saves = createQueueSaves();
    const { calls, server: s } = server();
    const first = saves.save('q', 'Mine', ['a'], s);
    assert.equal(await saves.save('q', 'Mine', ['a'], s), null);
    await first;
    assert.deepEqual(calls, ['make Mine', 'add p1 1']);
});

test('a_playlist_that_was_never_made_is_forgotten_on_cancel', async () => {
    const saves = createQueueSaves();
    await saves.save('q', 'Mine', ['a'], server({ make: refuse }).server);
    assert.equal(saves.get('q')?.made, null);
    saves.forget('q');
    assert.equal(saves.get('q'), null);
});
