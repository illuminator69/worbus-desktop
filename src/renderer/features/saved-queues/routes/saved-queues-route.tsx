import { type KeyboardEvent, Suspense, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { sendHubAct } from '/@/renderer/features/hub/utils/remote-queue';
import { escapePressed } from '/@/renderer/features/page-box/page-boxes';
import { useRestoreSavedQueue } from '/@/renderer/features/player/hooks/use-saved-queues';
import {
    type QueueAsk,
    SavedQueueView,
} from '/@/renderer/features/saved-queues/components/saved-queue-view';
import { removeSavedQueues } from '/@/renderer/features/saved-queues/utils/remove-saved-queues';
import {
    savedQueueCoverSongId,
    savedQueueSourceLine,
    savedQueueSubtitle,
    savedQueueTitle,
} from '/@/renderer/features/saved-queues/utils/saved-queue-format';
import { ForkListPage } from '/@/renderer/features/shared/components/fork-list-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import {
    type RowMenuItem,
    UnfoldingRow,
} from '/@/renderer/features/shared/components/unfolding-row';
import {
    SavedQueue,
    useCurrentServerId,
    useHubSavedQueueId,
    useSavedQueues,
    useSavedQueuesActions,
} from '/@/renderer/store';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Stack } from '/@/shared/components/stack/stack';
import { Text } from '/@/shared/components/text/text';
import { LibraryItem } from '/@/shared/types/domain-types';

// navi-connect: full-screen management view for the saved-queue history — rename, resume,
// save-as-playlist, remove individual entries, and clear the whole history. The home page's
// "Continue Listening" row is the compact companion; this is its "Manage" destination.

interface RowProps {
    entry: SavedQueue;
    isActive: boolean;
    serverId: string;
}

const NOTHING: QueueAsk = { saving: false, songs: false };

const SavedQueueRow = ({ entry, isActive, serverId }: RowProps) => {
    const { t } = useTranslation();
    const { isRestoring, restore } = useRestoreSavedQueue();
    const { rename } = useSavedQueuesActions();
    // The title the field was opened with: the song it resumes on can change meanwhile.
    const [renaming, setRenaming] = useState<null | string>(null);
    // `ask` stays while the row folds away, so it folds with what it had in it.
    const [open, setOpen] = useState(false);
    const [ask, setAsk] = useState(NOTHING);
    // Each unfolding starts at the first ten songs, also one that catches the row still folding.
    const [round, setRound] = useState(0);
    const unfold = (next: Partial<QueueAsk>) => {
        setAsk({ ...(open ? ask : NOTHING), ...next });
        if (!open) setRound(round + 1);
        setOpen(true);
    };

    // Apply locally AND tell the hub (which propagates to every client and echoes the
    // reconciled list back). Local-first matters: the hub silently ignores a rename for
    // a record it doesn't have yet — an offline-captured row it hasn't been sent — so
    // hub-only would drop the edit. The local write is also what makes the UI instant.
    const doRename = (name: string) => {
        setRenaming(null);
        // Saved as it was offered: the title goes on following the song it resumes on.
        if (!entry.name && name === renaming) return;
        rename(entry.id, name);
        sendHubAct('renameSavedQueue', { id: entry.id, name });
    };

    const menu: RowMenuItem[] = [
        { label: t('page.savedQueues.resume'), onSelect: () => void restore(entry) },
        {
            label: t('common.rename'),
            onSelect: () => setRenaming(savedQueueTitle(entry)),
            takesFocus: true,
        },
        {
            label: t('page.savedQueues.saveAsPlaylist'),
            onSelect: () => unfold({ saving: true }),
            takesFocus: true,
        },
        {
            label: t('page.savedQueues.removeFromHistory'),
            onSelect: () => removeSavedQueues([entry.id]),
        },
    ];

    return (
        <UnfoldingRow
            // Art of the track this queue resumes on, built from its id with OUR credentials.
            // Passing a peer's `coverImageUrl` as `src` meant rendering Worbus for Android's authed URL
            // against Worbus for Android's server - which is why these were empty placeholders.
            art={(className) => (
                <ItemImage
                    containerClassName={className}
                    id={savedQueueCoverSongId(entry)}
                    itemType={LibraryItem.SONG}
                    serverId={serverId}
                />
            )}
            disabled={isRestoring}
            lines={[
                `${savedQueueSubtitle(entry, isActive)} · ${new Date(entry.updatedAt).toLocaleDateString()}`,
                savedQueueSourceLine(entry),
            ]}
            menu={menu}
            onFold={() => setOpen(false)}
            onPress={() => void restore(entry)}
            onUnfold={() => unfold({ songs: true })}
            open={open}
            rename={
                renaming !== null
                    ? {
                          allowEmpty: true,
                          initial: renaming,
                          label: t('page.savedQueues.renameQueue'),
                          onCancel: () => setRenaming(null),
                          onSubmit: doRename,
                      }
                    : null
            }
            songs={{
                canOpen: true,
                label: t('page.savedQueues.showSongs', { name: savedQueueTitle(entry) }),
                open: open && ask.songs,
            }}
            title={`${isActive ? '▶ ' : ''}${savedQueueTitle(entry)}`}
        >
            <SavedQueueView
                ask={ask}
                entry={entry}
                isRestoring={isRestoring}
                key={round}
                onAsk={setAsk}
                onClose={() => setOpen(false)}
                onResume={() => void restore(entry)}
                serverId={serverId}
            />
        </UnfoldingRow>
    );
};

/** "Clear all", asked where it stands: it takes the history on every device, and has no undo. */
const ClearAll = ({ count, onClear }: { count: number; onClear: () => void }) => {
    const { t } = useTranslation();
    const [asking, setAsking] = useState(false);
    const start = useRef<HTMLButtonElement>(null);
    const cancel = useRef<HTMLButtonElement>(null);
    const was = useRef(asking);
    useEffect(() => {
        if (was.current === asking) return;
        was.current = asking;
        (asking ? cancel : start).current?.focus({ preventScroll: true });
    }, [asking]);

    if (!asking) {
        return (
            <Button data-clear-all="" onClick={() => setAsking(true)} ref={start} variant="subtle">
                {t('naviConnect.savedQueues.clearAll')}
            </Button>
        );
    }
    return (
        <Group
            data-clear-all="asking"
            gap="xs"
            onKeyDown={(event: KeyboardEvent) => {
                if (!escapePressed(event)) return;
                event.stopPropagation();
                setAsking(false);
            }}
            style={{ flexShrink: 0 }}
            wrap="nowrap"
        >
            <Text role="status" size="sm" style={{ whiteSpace: 'nowrap' }}>
                {t('naviConnect.savedQueues.clearAllAsk', { count })}
            </Text>
            <Button
                onClick={() => {
                    setAsking(false);
                    onClear();
                }}
                style={{ flexShrink: 0 }}
                variant="state-error"
            >
                {t('common.clear')}
            </Button>
            <Button
                onClick={() => setAsking(false)}
                ref={cancel}
                style={{ flexShrink: 0 }}
                variant="subtle"
            >
                {t('common.cancel')}
            </Button>
        </Group>
    );
};

const SavedQueuesRoute = () => {
    const serverId = useCurrentServerId();
    const queues = useSavedQueues();
    const activeId = useHubSavedQueueId();
    const { t } = useTranslation();

    // Current queue pinned to the top, then most-recently-updated. A record with no serverId is
    // NOT filtered out: Worbus for Android's rows carry none (single-server setup, no such column over there),
    // and a strict equality test silently hid every queue the phone had captured.
    const entries = (serverId ? queues.filter((q) => !q.serverId || q.serverId === serverId) : [])
        .slice()
        .sort((a, b) => {
            if (a.id === activeId) return -1;
            if (b.id === activeId) return 1;
            return b.updatedAt - a.updatedAt;
        });

    return (
        <ForkListPage
            actions={
                entries.length > 0 && (
                    // The listed ones: another server's history is not shown here, so it stays.
                    <ClearAll
                        count={entries.length}
                        onClear={() => removeSavedQueues(entries.map((entry) => entry.id))}
                    />
                )
            }
            count={entries.length}
            title={t('naviConnect.savedQueues.title')}
        >
            {entries.length === 0 ? (
                <Text isMuted>{t('naviConnect.savedQueues.empty')}</Text>
            ) : (
                <Stack gap="sm">
                    {entries.map((entry) => (
                        <SavedQueueRow
                            entry={entry}
                            isActive={entry.id === activeId}
                            key={entry.id}
                            serverId={serverId as string}
                        />
                    ))}
                </Stack>
            )}
        </ForkListPage>
    );
};

const SavedQueuesRouteWithBoundary = () => {
    return (
        <PageErrorBoundary>
            <Suspense fallback={<Spinner container />}>
                <SavedQueuesRoute />
            </Suspense>
        </PageErrorBoundary>
    );
};

export default SavedQueuesRouteWithBoundary;
