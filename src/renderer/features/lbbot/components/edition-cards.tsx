import clsx from 'clsx';
import { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './source-cards.module.css';

import { ReleasePill } from '/@/renderer/features/discography/components/release-pill';
import { Fold } from '/@/renderer/features/motion/fold';
import { HoldWhile } from '/@/renderer/features/motion/hold-while';
import { useDrawnWhileFolding } from '/@/renderer/features/page-box/page-box';
import chipStyles from '/@/shared/components/chip/chip.module.css';
import { Skeleton } from '/@/shared/components/skeleton/skeleton';

export interface EditionCard {
    /** The release the album is tagged as now. */
    current: boolean;
    more: string;
    name: string;
    releaseMbid: string;
}

/**
 * MusicBrainz releases as radio cards, with the source cards' look: picking one compares the album's
 * files with it at once, and what that says, with Apply, unfolds inside the picked card.
 */
export const EditionCards = ({
    disabled,
    editions,
    onPick,
    picked,
    underPicked,
}: {
    disabled?: boolean;
    editions: EditionCard[];
    onPick: (releaseMbid: string) => void;
    picked: null | string;
    underPicked: ReactNode;
}) => {
    const { t } = useTranslation();
    return (
        <div
            aria-label={t('naviConnect.matchBox.editions')}
            className={styles.cards}
            role="radiogroup"
        >
            {editions.map((edition) => (
                <Card
                    disabled={disabled}
                    edition={edition}
                    isPicked={edition.releaseMbid === picked}
                    key={edition.releaseMbid}
                    onPick={onPick}
                    under={underPicked}
                />
            ))}
        </div>
    );
};

const Card = ({
    disabled,
    edition,
    isPicked,
    onPick,
    under,
}: {
    disabled?: boolean;
    edition: EditionCard;
    isPicked: boolean;
    onPick: (releaseMbid: string) => void;
    under: ReactNode;
}) => {
    const drawn = useDrawnWhileFolding(isPicked);
    return (
        <div
            className={styles.card}
            data-edition={edition.releaseMbid}
            data-selected={isPicked ? 'true' : undefined}
        >
            <button
                aria-checked={isPicked}
                className={clsx(chipStyles.chip, styles.head)}
                disabled={disabled}
                onClick={() => onPick(edition.releaseMbid)}
                role="radio"
                type="button"
            >
                <span aria-hidden="true" className={styles.radio} />
                <span className={styles.body}>
                    <span className={styles.folder} title={edition.name}>
                        {edition.name}
                    </span>
                    {edition.more && <span className={styles.meta}>{edition.more}</span>}
                    {edition.current && (
                        <span className={styles.pills}>
                            <ReleasePill tone="owned">Tagged now</ReleasePill>
                        </span>
                    )}
                </span>
            </button>
            {/* The last picked card folds away with what it said, not with the new pick's words. */}
            <Fold name="edition" open={isPicked}>
                {drawn && (
                    <div className={styles.expanded}>
                        <HoldWhile hold={!isPicked}>{under}</HoldWhile>
                    </div>
                )}
            </Fold>
        </div>
    );
};

/** The cards' place while lb-bot reads them. */
export const EditionCardsSkeleton = () => (
    <div aria-hidden="true" className={styles.cards}>
        {[0, 1, 2].map((n) => (
            <Skeleton height={64} key={n} />
        ))}
    </div>
);
