import clsx from 'clsx';

import styles from './album-match-covers.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import chipStyles from '/@/shared/components/chip/chip.module.css';
import { LibraryItem } from '/@/shared/types/domain-types';
import { LbBotCover } from '/@/shared/types/lbbot-types';

/** The Cover Art Archive's covers for the release, and keeping the current one ('' chosen). */
export const AlbumMatchCovers = ({
    chosen,
    covers,
    disabled,
    onChoose,
}: {
    chosen: string;
    covers: LbBotCover[];
    disabled?: boolean;
    onChoose: (url: string) => void;
}) => (
    <div className={styles.covers}>
        <button
            aria-pressed={chosen === ''}
            className={clsx(chipStyles.chip, styles.cover, styles.keep, {
                [styles.chosen]: chosen === '',
            })}
            disabled={disabled}
            onClick={() => onChoose('')}
            type="button"
        >
            Keep the current cover
        </button>
        {covers.map((cover) => (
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
                {/* The app's image: a cover the Archive lists but cannot serve shows the album
                    placeholder, not a broken-image icon. */}
                <ItemImage
                    className={styles.coverImage}
                    containerClassName={styles.coverThumb}
                    itemType={LibraryItem.ALBUM}
                    src={cover.thumb}
                    type="table"
                />
                {cover.source === 'release' ? 'This release' : 'Release group'}
            </button>
        ))}
    </div>
);
