import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import { api } from '/@/renderer/api';
import { useAddToPlaylist } from '/@/renderer/features/playlists/mutations/add-to-playlist-mutation';
import { useCreatePlaylist } from '/@/renderer/features/playlists/mutations/create-playlist-mutation';
import { queueSaves } from '/@/renderer/features/saved-queues/utils/queue-saves';
import { savedQueueTitle } from '/@/renderer/features/saved-queues/utils/saved-queue-format';
import { NameField } from '/@/renderer/features/shared/components/name-field';
import { SavedQueue } from '/@/renderer/store';
import { Stack } from '/@/shared/components/stack/stack';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';
import { PlaylistListSort, SortOrder } from '/@/shared/types/domain-types';

/** The lines on screen now, by queue: a failure nobody is looking at is said in a toast. */
const shown = new Map<string, number>();

/**
 * A saved queue as a playlist, asked in the page: only its name (a description or making it public is
 * the playlist's own editing). All of the queue's songs go in, not only the shown ones. If the
 * playlist was made and its songs were refused, Save adds the songs to that playlist, never a second.
 */
export const SaveQueueLine = ({
    entry,
    onDone,
    serverId,
}: {
    entry: SavedQueue;
    onDone: () => void;
    serverId: string;
}) => {
    const { t } = useTranslation();
    const create = useCreatePlaylist({});
    const add = useAddToPlaylist({});
    const { id } = entry;
    const save = useSyncExternalStore(queueSaves.subscribe, () => queueSaves.get(id));
    const [initial] = useState(() => save?.name ?? savedQueueTitle(entry));
    const busy = !!save?.busy;

    useEffect(() => {
        shown.set(id, (shown.get(id) ?? 0) + 1);
        return () => {
            shown.set(id, (shown.get(id) ?? 1) - 1);
        };
    }, [id]);

    // Done, whichever line of this queue started it.
    const done = useRef(onDone);
    useEffect(() => {
        done.current = onDone;
    });
    const was = useRef(busy);
    useEffect(() => {
        if (was.current && !save) done.current();
        was.current = busy;
    }, [busy, save]);

    const run = async (name: string) => {
        const apiClientProps = { serverId };
        const result = await queueSaves.save(
            id,
            name,
            entry.songs.map((song) => song.id),
            {
                add: (playlistId, songId) =>
                    add.mutateAsync({
                        apiClientProps,
                        body: { songId: [...songId] },
                        query: { id: playlistId },
                    }),
                look: async (playlistId) => {
                    const list = await api.controller.getPlaylistList({
                        apiClientProps,
                        query: {
                            limit: 10000,
                            sortBy: PlaylistListSort.NAME,
                            sortOrder: SortOrder.ASC,
                            startIndex: 0,
                        },
                    });
                    const made = list.items.find((playlist) => playlist.id === playlistId);
                    if (!made) return 'gone';
                    return made.songCount ? 'filled' : 'empty';
                },
                make: async (playlistName) => {
                    const made = await create.mutateAsync({
                        apiClientProps,
                        body: { name: playlistName },
                    });
                    if (!made?.id) throw new Error(t('error.genericError'));
                    return made.id;
                },
            },
        );
        if (typeof result === 'number') {
            toast.success({ message: t('page.savedQueues.savedTracks', { count: result, name }) });
        } else if (result && !shown.get(id)) {
            const message = result.problem;
            toast.error({
                message: result.made
                    ? t('page.savedQueues.madeWithoutTracksLater', { message })
                    : t('page.savedQueues.couldNotMake', { message }),
                title: name,
            });
            queueSaves.forget(id);
        }
    };

    return (
        <Stack data-save-queue={id} gap="xs">
            <NameField
                busy={busy}
                initial={initial}
                label={t('page.savedQueues.playlistName')}
                locked={!!save?.made}
                onCancel={() => {
                    queueSaves.forget(id);
                    onDone();
                }}
                onSubmit={(name) => void run(name)}
            />
            {save?.problem && (
                <Text c="red" role="alert" size="sm">
                    {t(
                        save.made
                            ? 'page.savedQueues.madeWithoutTracks'
                            : 'page.savedQueues.couldNotMake',
                        { message: save.problem },
                    )}
                </Text>
            )}
        </Stack>
    );
};
