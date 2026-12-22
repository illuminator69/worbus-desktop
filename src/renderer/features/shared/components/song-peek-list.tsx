import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './song-peek-list.module.css';

import {
    PreviewSongRow,
    PreviewSongRowSkeleton,
} from '/@/renderer/features/shared/components/preview-song-row';
import {
    earlierCount,
    keepPeek,
    moreCount,
    openPeek,
    PEEK_SONGS,
    showEarlier,
    showMore,
} from '/@/renderer/features/shared/song-peek';
import { Button } from '/@/shared/components/button/button';
import { Song } from '/@/shared/types/domain-types';

const trackTime = (durationMs: null | number | undefined): string => {
    const total = Math.round((durationMs ?? 0) / 1000);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

type PeekSong = Pick<
    Song,
    '_serverId' | 'album' | 'artistName' | 'duration' | 'id' | 'imageId' | 'imageUrl' | 'name'
>;

/**
 * The songs of a saved queue or a mix, in the page: ten, and fifty more each time they are asked for
 * (`song-peek.ts`). Only the shown ones are drawn. With `current`, a saved queue: it opens at the
 * song the queue resumes on, and the rows are numbered.
 */
export const SongPeekList = ({
    current,
    songs,
    stale = false,
}: {
    current?: number;
    songs: readonly PeekSong[];
    stale?: boolean;
}) => {
    const { t } = useTranslation();
    const total = songs.length;
    // Where it opened stays, also while the queue plays on and its resume song moves.
    const [asked, setAsked] = useState(() => openPeek(total, current));
    const peek = keepPeek(asked, total);
    const earlier = earlierCount(peek);
    const more = moreCount(peek, total);
    const numbered = current !== undefined;

    return (
        <div className={styles.list} data-song-peek={total} data-stale={stale}>
            {earlier > 0 && (
                <Button
                    className={styles.more}
                    data-peek-earlier=""
                    onClick={() => setAsked(showEarlier(peek))}
                    size="compact-sm"
                    variant="subtle"
                >
                    {t('naviConnect.songPeek.earlier', { count: earlier })}
                </Button>
            )}
            {songs.slice(peek.from, peek.to).map((song, offset) => {
                const n = peek.from + offset;
                return (
                    <PreviewSongRow
                        current={n === current}
                        imageId={song.imageId}
                        imageUrl={song.imageUrl}
                        index={numbered ? n + 1 : undefined}
                        key={`${song.id}-${n}`}
                        serverId={song._serverId}
                        subtitle={[song.artistName, song.album].filter(Boolean).join(' · ')}
                        title={
                            n === current
                                ? t('naviConnect.songPeek.resumesHere', { name: song.name })
                                : song.name
                        }
                        trailing={trackTime(song.duration)}
                    />
                );
            })}
            {more > 0 && (
                <Button
                    className={styles.more}
                    data-peek-more=""
                    onClick={() => setAsked(showMore(peek, total))}
                    size="compact-sm"
                    variant="subtle"
                >
                    {t('naviConnect.songPeek.more', { count: more })}
                </Button>
            )}
        </div>
    );
};

/** The list before its songs are known, in the height it opens with. */
export const SongPeekSkeleton = () => (
    <div aria-hidden className={styles.list}>
        {Array.from({ length: PEEK_SONGS }, (_, index) => (
            <PreviewSongRowSkeleton key={index} />
        ))}
    </div>
);
