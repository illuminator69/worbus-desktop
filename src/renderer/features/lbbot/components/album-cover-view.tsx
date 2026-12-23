import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
    AlbumChanged,
    UndoButton,
    UndoRefused,
} from '/@/renderer/features/lbbot/components/album-changed';
import { AlbumMatchCovers } from '/@/renderer/features/lbbot/components/album-match-covers';
import { FailedLine } from '/@/renderer/features/lbbot/components/job-failures';
import { type AlbumChange } from '/@/renderer/features/lbbot/hooks/use-album-change';
import { setAlbumCover } from '/@/renderer/features/lbbot/hooks/use-lbbot';
import {
    describeAlbumFailure,
    undoTakesTags,
} from '/@/renderer/features/lbbot/utils/album-override';
import { forgetAlbumCovers } from '/@/renderer/features/lbbot/utils/forget-album-covers';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Stack } from '/@/shared/components/stack/stack';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';
import { Album } from '/@/shared/types/domain-types';
import { LbBotAlbumState } from '/@/shared/types/lbbot-types';

/**
 * "Change cover": the album's cover alone, from the Cover Art Archive. The covers are there on
 * opening, their places held while they are read (`state` is null until lb-bot has said which release
 * the album is). The release and the tags stay.
 */
export const AlbumCoverView = ({
    album,
    change,
    state,
}: {
    album: Album;
    change: AlbumChange;
    state: LbBotAlbumState | null;
}) => {
    const { t } = useTranslation();
    const queryClient = useQueryClient();
    const { busy, failure, lookup, needsLookup, rgid } = change;
    const [coverUrl, setCoverUrl] = useState('');
    /** The cover last saved here. */
    const [saved, setSaved] = useState('');

    // The POST is synchronous, so its own 200 is the answer: the row is not followed (it would read
    // as an apply of 0 files, or show an older row's counts).
    const saveCover = async () => {
        if (!coverUrl) return;
        change.setBusy(true);
        change.setFailure(null);
        const result = await setAlbumCover(album.id, coverUrl);
        change.setBusy(false);
        if (!result.ok || !result.data) {
            change.refused('cover', describeAlbumFailure(result));
            return;
        }
        if (!change.shown()) {
            toast.success({
                message: t('naviConnect.matchBox.coverSavedAway', { album: album.name }),
            });
        }
        setSaved(coverUrl);
        setCoverUrl('');
        // Review M2: the folder cover is written; the covers this session keeps are dropped now and
        // again on the `library` frame lb-bot sends once Navidrome has rescanned the album.
        forgetAlbumCovers([album.id]);
        // The row it created (or updated) is what Undo needs; the lists follow.
        void queryClient.invalidateQueries({
            queryKey: ['lbbot', 'overrides'],
            refetchType: 'all',
        });
        void change.stateQuery.refetch();
    };

    const choose = (url: string) => {
        setCoverUrl(url);
        change.setFailure(null);
    };

    const reading = !state || (needsLookup && lookup.isFetching);
    const nothingToAsk = !reading && !rgid && !state.releaseMbid;
    const override = state?.override;

    return (
        <div data-match-stage="cover">
            <Stack gap="sm">
                {!saved && <AlbumChanged change={change} />}
                {nothingToAsk && lookup.isError && (
                    <FailedLine
                        message="Your Worbus Server couldn't look this album up, so its covers can't be listed."
                        onRetry={() => void lookup.refetch()}
                    />
                )}
                {nothingToAsk && !lookup.isError && (
                    <Text isMuted size="sm">
                        {t('naviConnect.matchBox.coverNeedsMatch')}
                    </Text>
                )}
                {!nothingToAsk && (
                    <>
                        {/* Above the covers, like Apply: in view however many there are, and nothing
                            moves when one is picked. */}
                        {saved && !coverUrl ? (
                            <Group gap="sm">
                                <Text role="status" size="sm">
                                    {t('naviConnect.matchBox.coverSaved')}
                                </Text>
                                <UndoButton change={change} />
                                {override && undoTakesTags(override) && (
                                    <Text isMuted size="sm">
                                        {t('naviConnect.matchBox.undoTakesTags')}
                                    </Text>
                                )}
                            </Group>
                        ) : (
                            <Group gap="sm">
                                <Button
                                    data-match-save-cover=""
                                    disabled={busy || !coverUrl}
                                    loading={busy}
                                    onClick={() => void saveCover()}
                                    size="compact-sm"
                                    variant="filled"
                                >
                                    {t('naviConnect.matchBox.saveCover')}
                                </Button>
                                <Text isMuted size="sm">
                                    {override && undoTakesTags(override)
                                        ? t('naviConnect.matchBox.coverOnlyRetagged')
                                        : t('naviConnect.matchBox.coverOnly')}
                                </Text>
                            </Group>
                        )}
                        {saved && <UndoRefused change={change} />}
                        {failure?.at === 'cover' && (
                            <FailedLine
                                message={failure.message}
                                onRetry={
                                    failure.kind === 'retry' ? () => void saveCover() : undefined
                                }
                            />
                        )}
                        <AlbumMatchCovers
                            album={album}
                            chosen={coverUrl}
                            disabled={busy}
                            onChoose={choose}
                            reading={reading}
                            releaseMbid={state?.releaseMbid ?? ''}
                            rgid={rgid}
                            saved={saved}
                        />
                    </>
                )}
            </Stack>
        </div>
    );
};
