import { useTranslation } from 'react-i18next';

import { SaveQueueLine } from '/@/renderer/features/saved-queues/components/save-queue-line';
import { savedQueueDuration } from '/@/renderer/features/saved-queues/utils/saved-queue-format';
import { SongPeekList } from '/@/renderer/features/shared/components/song-peek-list';
import { SavedQueue } from '/@/renderer/store';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Text } from '/@/shared/components/text/text';

/** What is asked for of one saved queue: its songs, the name of a playlist to make of it, or both. */
export interface QueueAsk {
    saving: boolean;
    songs: boolean;
}

/**
 * Inside a saved queue: Resume and Save as playlist, then its songs from the one it resumes on.
 * Restoring replaces what is playing, so what is in it is seen first. In the row on the Saved queues
 * page, and in the box under the cards on Home and in a mood.
 */
export const SavedQueueView = ({
    ask,
    entry,
    isRestoring,
    onAsk,
    onClose,
    onResume,
    serverId,
}: {
    ask: QueueAsk;
    entry: SavedQueue;
    isRestoring: boolean;
    onAsk: (ask: QueueAsk) => void;
    onClose: () => void;
    onResume: () => void;
    serverId: string;
}) => {
    const { t } = useTranslation();
    return (
        <>
            {ask.songs && (
                <Group gap="xs">
                    <Button
                        data-queue-resume=""
                        disabled={isRestoring}
                        onClick={() => {
                            onClose();
                            onResume();
                        }}
                        size="compact-sm"
                        variant="filled"
                    >
                        {t('page.savedQueues.resume')}
                    </Button>
                    <Button
                        aria-expanded={ask.saving}
                        data-queue-save=""
                        onClick={() => onAsk({ ...ask, saving: !ask.saving })}
                        size="compact-sm"
                        variant="default"
                    >
                        {t('page.savedQueues.saveAsPlaylist')}
                    </Button>
                    <Text isMuted size="xs">
                        {savedQueueDuration(entry)}
                    </Text>
                </Group>
            )}
            {ask.saving && (
                <SaveQueueLine
                    entry={entry}
                    onDone={() => (ask.songs ? onAsk({ ...ask, saving: false }) : onClose())}
                    serverId={serverId}
                />
            )}
            {ask.songs && <SongPeekList current={entry.currentIndex} songs={entry.songs} />}
        </>
    );
};
