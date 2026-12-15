import { useTranslation } from 'react-i18next';

import styles from './ownership-badge.module.css';

/**
 * The one ownership pill on Browse, Fresh and Discover covers: "Not in library" / "In your library".
 * Feed tiles draw it only for what the library lacks (an owned tile shows no pill). It sits at the cover's
 * top-end inside a `corners` badge slot, on a scrim that keeps its text readable over any cover.
 */
export const OwnershipBadge = ({ owned }: { owned: boolean }) => {
    const { t } = useTranslation();
    return (
        <span className={styles.pill} data-owned-badge={owned ? 'owned' : 'not-owned'}>
            {owned ? t('naviConnect.browse.inLibrary') : t('naviConnect.browse.notInLibrary')}
        </span>
    );
};

/** A chart position, at the cover's top-start, on the same scrim. */
export const RankChip = ({ rank }: { rank: number }) => (
    <span className={styles.rank} data-rank-chip>
        {rank}
    </span>
);
