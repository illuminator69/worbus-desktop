import { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import {
    SongPeekList,
    SongPeekSkeleton,
} from '/@/renderer/features/shared/components/song-peek-list';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Text } from '/@/shared/components/text/text';
import { Song } from '/@/shared/types/domain-types';

/**
 * A mix that was built to be looked at: Play these plays exactly these songs, all of them and not only
 * the shown ones; Build again draws another set, and what is shown stays until it is there. The mixes'
 * rows and the mood tiles' box share it.
 */
export const BuiltSongs = ({
    building,
    note,
    onAgain,
    onPlay,
    problem,
    round,
    songs,
}: {
    building: boolean;
    /** What this list is, beside the buttons. */
    note: string;
    onAgain: () => void;
    onPlay: () => void;
    /** Instead of the songs: there are none, or they could not be had. */
    problem?: ReactNode;
    /** Goes up with each new set, so it opens at its first ten. */
    round: number;
    songs: null | readonly Song[];
}) => {
    const { t } = useTranslation();
    const hasSongs = !!songs && songs.length > 0;
    return (
        <>
            {problem}
            <Group data-built={building ? 'building' : hasSongs ? 'ready' : 'none'} gap="xs">
                {(hasSongs || building) && (
                    <Button
                        data-built-play=""
                        disabled={building}
                        onClick={onPlay}
                        size="compact-sm"
                        variant="filled"
                    >
                        {t('naviConnect.mixPreview.playThese')}
                    </Button>
                )}
                <Button
                    // Not `disabled`: a press on it keeps focus here for the next one.
                    aria-disabled={building}
                    data-built-again=""
                    data-disabled={building || undefined}
                    onClick={building ? undefined : onAgain}
                    size="compact-sm"
                    variant="default"
                >
                    {t('naviConnect.mixPreview.again')}
                </Button>
                {(hasSongs || building) && (
                    <Text aria-live="polite" isMuted size="xs">
                        {note}
                    </Text>
                )}
            </Group>
            {hasSongs ? (
                <SongPeekList key={round} songs={songs} stale={building} />
            ) : (
                building && <SongPeekSkeleton />
            )}
        </>
    );
};
