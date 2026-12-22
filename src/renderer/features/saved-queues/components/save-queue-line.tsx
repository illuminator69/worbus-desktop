import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useMountedRef } from '/@/renderer/features/page-box/page-box';
import { useAddToPlaylist } from '/@/renderer/features/playlists/mutations/add-to-playlist-mutation';
import { useCreatePlaylist } from '/@/renderer/features/playlists/mutations/create-playlist-mutation';
import { savedQueueTitle } from '/@/renderer/features/saved-queues/utils/saved-queue-format';
import { NameField } from '/@/renderer/features/shared/components/name-field';
import { SavedQueue } from '/@/renderer/store';
import { Stack } from '/@/shared/components/stack/stack';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';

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
    const mounted = useMountedRef();
    const made = useRef<null | { id: string; songs: string[] }>(null);
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<null | { made: boolean; message: string }>(null);
    const [initial] = useState(() => savedQueueTitle(entry));

    const save = async (name: string) => {
        setBusy(true);
        setProblem(null);
        try {
            if (!made.current) {
                const songs = entry.songs.map((song) => song.id);
                const playlist = await create.mutateAsync({
                    apiClientProps: { serverId },
                    body: { name },
                });
                if (!playlist?.id) throw new Error(t('error.genericError'));
                made.current = { id: playlist.id, songs };
            }
            await add.mutateAsync({
                apiClientProps: { serverId },
                body: { songId: made.current.songs },
                query: { id: made.current.id },
            });
            toast.success({
                message: t('page.savedQueues.savedTracks', {
                    count: made.current.songs.length,
                    name,
                }),
            });
            if (mounted.current) onDone();
        } catch (error) {
            const failure = {
                made: made.current !== null,
                message: t(
                    made.current
                        ? 'page.savedQueues.madeWithoutTracks'
                        : 'page.savedQueues.couldNotMake',
                    { message: (error as Error).message },
                ),
            };
            if (mounted.current) {
                setProblem(failure);
                setBusy(false);
            } else {
                toast.error({ message: failure.message, title: name });
            }
        }
    };

    return (
        <Stack data-save-queue={entry.id} gap="xs">
            <NameField
                busy={busy}
                initial={initial}
                label={t('page.savedQueues.playlistName')}
                locked={problem?.made}
                onCancel={onDone}
                onSubmit={(name) => void save(name)}
            />
            {problem && (
                <Text c="red" role="alert" size="sm">
                    {problem.message}
                </Text>
            )}
        </Stack>
    );
};
