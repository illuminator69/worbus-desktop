import clsx from 'clsx';
import { useTranslation } from 'react-i18next';

import styles from './album-match-covers.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { FailedLine } from '/@/renderer/features/lbbot/components/job-failures';
import { useAlbumCovers } from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { describeAlbumFailure } from '/@/renderer/features/lbbot/utils/album-override';
import chipStyles from '/@/shared/components/chip/chip.module.css';
import { Skeleton } from '/@/shared/components/skeleton/skeleton';
import { Text } from '/@/shared/components/text/text';
import { Album, LibraryItem } from '/@/shared/types/domain-types';

/** Places held while the covers are read: the Archive mostly has one front for a release and one for its group. */
const PLACES = [0, 1];

/**
 * The album's cover now (chosen while `chosen` is ''), then the Cover Art Archive's for a release. The
 * current one and the others' places are drawn at once, so the row has its height before the answer; a
 * cover takes over its place as it stands and only its picture and words fade in.
 */
export const AlbumMatchCovers = ({
    album,
    chosen,
    disabled,
    onChoose,
    reading = false,
    releaseMbid,
    rgid,
    saved = '',
}: {
    album: Album;
    chosen: string;
    disabled?: boolean;
    onChoose: (url: string) => void;
    /** What to ask about is not known yet. */
    reading?: boolean;
    releaseMbid: string;
    rgid: string;
    /** The cover just saved: the current one from then on, though Navidrome shows it only once it has rescanned. */
    saved?: string;
}) => {
    const { t } = useTranslation();
    const query = useAlbumCovers(rgid, releaseMbid, !reading);
    const covers = query.data?.ok ? (query.data.data ?? []) : null;
    const failure = query.data && !query.data.ok ? describeAlbumFailure(query.data) : null;
    const savedThumb = saved ? covers?.find((cover) => cover.full === saved)?.thumb : undefined;
    const waiting = reading || (!covers && query.isFetching);

    return (
        <div aria-busy={waiting} data-match-covers={waiting ? 'reading' : 'read'}>
            <div className={styles.covers}>
                <button
                    aria-pressed={chosen === ''}
                    className={clsx(chipStyles.chip, styles.cover, {
                        [styles.chosen]: chosen === '',
                    })}
                    disabled={disabled}
                    onClick={() => onChoose('')}
                    type="button"
                >
                    {savedThumb ? (
                        <ItemImage
                            className={styles.coverImage}
                            containerClassName={styles.coverThumb}
                            itemType={LibraryItem.ALBUM}
                            src={savedThumb}
                            type="table"
                        />
                    ) : (
                        <ItemImage
                            className={styles.coverImage}
                            containerClassName={styles.coverThumb}
                            id={album.imageId}
                            itemType={LibraryItem.ALBUM}
                            serverId={album._serverId}
                            src={album.imageUrl}
                            type="itemCard"
                        />
                    )}
                    {t('naviConnect.matchBox.currentCover')}
                </button>
                {waiting &&
                    PLACES.map((place) => (
                        <div aria-hidden="true" className={styles.place} key={place}>
                            <Skeleton
                                borderRadius="var(--theme-radius-md)"
                                className={styles.placeThumb}
                            />
                        </div>
                    ))}
                {!waiting &&
                    covers?.map((cover) => (
                        <button
                            aria-pressed={chosen === cover.full}
                            className={clsx(chipStyles.chip, styles.cover, {
                                [styles.chosen]: chosen === cover.full,
                            })}
                            disabled={disabled}
                            key={cover.full}
                            onClick={() => onChoose(cover.full)}
                            type="button"
                        >
                            {/* The app's image: a cover the Archive lists but cannot serve shows the
                                album placeholder, not a broken-image icon. */}
                            <ItemImage
                                className={styles.coverImage}
                                containerClassName={styles.coverThumb}
                                itemType={LibraryItem.ALBUM}
                                src={cover.thumb}
                                type="table"
                            />
                            <span className={styles.arriving}>
                                {t(
                                    cover.source === 'release'
                                        ? 'naviConnect.matchBox.coverOfRelease'
                                        : 'naviConnect.matchBox.coverOfGroup',
                                )}
                            </span>
                        </button>
                    ))}
            </div>
            {!waiting && failure && (
                <div className={styles.under}>
                    <FailedLine
                        message={failure.message}
                        onRetry={failure.kind === 'retry' ? () => void query.refetch() : undefined}
                    />
                </div>
            )}
            {!waiting && covers?.length === 0 && (
                <Text className={styles.under} isMuted size="sm">
                    {t('naviConnect.matchBox.noCovers')}
                </Text>
            )}
        </div>
    );
};
