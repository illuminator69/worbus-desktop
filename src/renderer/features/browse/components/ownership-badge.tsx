import { type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './ownership-badge.module.css';

import { useTileFill } from '/@/renderer/features/lbbot/stores/active-fills.store';

/**
 * A release's download in the ownership pill's place (`useTileFill`), as on the artist page; how far
 * it is runs along the pill's foot, so the pill keeps its height. Nothing when there is none.
 */
export const FillBadge = ({ rgid }: { rgid: string }) => {
    const fill = useTileFill(rgid);
    if (!fill) return null;
    return (
        <span
            className={styles.pill}
            data-fill={fill.failed ? 'failed' : fill.running ? 'running' : 'ended'}
            style={{ '--fill': `${fill.percent}%` } as CSSProperties}
        >
            {fill.word}
        </span>
    );
};

/**
 * The one ownership pill on Browse, Fresh and Discover covers: "Not in library" / "In your library".
 * Feed tiles draw it only for what the library lacks (an owned tile shows no pill). It sits at the cover's
 * top-end inside a `corners` badge slot, on a scrim that keeps its text readable over any cover.
 * With the tile's `rgid`, its download takes the pill's place (`FillBadge`).
 */
export const OwnershipBadge = ({ owned, rgid = '' }: { owned: boolean; rgid?: string }) => {
    const { t } = useTranslation();
    if (useTileFill(rgid) && !owned) return <FillBadge rgid={rgid} />;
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
