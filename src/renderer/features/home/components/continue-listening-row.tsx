import clsx from 'clsx';
import { useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './continue-listening-row.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { type ArrivalProps, useArrival } from '/@/renderer/features/motion/use-arrival';
import { openerOf } from '/@/renderer/features/page-box/page-box';
import { pageBoxes, pageBoxKey } from '/@/renderer/features/page-box/page-boxes';
import { useRestoreSavedQueue } from '/@/renderer/features/player/hooks/use-saved-queues';
import { SavedQueueBox } from '/@/renderer/features/saved-queues/components/saved-queue-box';
import { type QueueAsk } from '/@/renderer/features/saved-queues/components/saved-queue-view';
import { queueBoxView } from '/@/renderer/features/saved-queues/utils/queue-box-view';
import { removeSavedQueues } from '/@/renderer/features/saved-queues/utils/remove-saved-queues';
import {
    savedQueueTitle as queueTitle,
    savedQueueCoverSongId,
    savedQueueSubtitle,
} from '/@/renderer/features/saved-queues/utils/saved-queue-format';
import { type RowMenuItem, RowMenus } from '/@/renderer/features/shared/components/unfolding-row';
import {
    SavedQueue,
    useContinueListening,
    useCurrentServerId,
    useHubSavedQueueId,
} from '/@/renderer/store';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import chipStyles from '/@/shared/components/chip/chip.module.css';
import { DropdownMenu } from '/@/shared/components/dropdown-menu/dropdown-menu';
import { Icon } from '/@/shared/components/icon/icon';
import { LibraryItem } from '/@/shared/types/domain-types';

interface CardProps {
    arrival?: ArrivalProps;
    entry: SavedQueue;
    isActive: boolean;
    /** Its songs, or a playlist of it: in the box under the cards, which gives focus back to `opener`. */
    onAsk: (ask: QueueAsk, opener: HTMLElement | null) => void;
}

const ContinueListeningCard = ({ arrival, entry, isActive, onAsk }: CardProps) => {
    const { t } = useTranslation();
    const { isRestoring, restore } = useRestoreSavedQueue();
    const more = useRef<HTMLButtonElement>(null);

    const menu: RowMenuItem[] = [
        { label: t('page.savedQueues.resume'), onSelect: () => void restore(entry) },
        {
            label: t('page.savedQueues.previewQueue'),
            onSelect: () => onAsk({ saving: false, songs: true }, more.current),
            takesFocus: true,
        },
        {
            label: t('page.savedQueues.saveAsPlaylist'),
            onSelect: () => onAsk({ saving: true, songs: false }, more.current),
            takesFocus: true,
        },
        {
            label: t('page.savedQueues.removeFromHistory'),
            onSelect: () => removeSavedQueues([entry.id]),
        },
    ];

    // The card is the button (a click resumes); the ellipsis beside it opens the menu, and a
    // right-click opens the same menu.
    return (
        <RowMenus items={menu}>
            {(dropdown) => (
                <div
                    // M1: the card answers the pointer as a surface Button does (lighter 5%).
                    className={clsx(chipStyles.chip, styles.card, arrival?.className)}
                    data-arrive={arrival?.['data-arrive']}
                    data-continue-card={entry.id}
                    style={arrival?.style}
                >
                    <button
                        aria-busy={isRestoring || undefined}
                        className={styles.main}
                        disabled={isRestoring}
                        onClick={() => void restore(entry)}
                        type="button"
                    >
                        <ItemImage
                            containerClassName={styles.cover}
                            // Resolved from the resume track's id with our own credentials:
                            // a peer's `coverImageUrl` is an authed URL for its server.
                            id={savedQueueCoverSongId(entry)}
                            itemType={LibraryItem.SONG}
                            type="table"
                        />
                        <span className={styles.text}>
                            <span className={styles.title}>
                                {`${isActive ? '▶ ' : ''}${queueTitle(entry)}`}
                            </span>
                            <span className={styles.subtitle}>
                                {savedQueueSubtitle(entry, isActive)}
                            </span>
                        </span>
                        <Icon className={styles.glyph} icon="mediaPlay" />
                    </button>
                    <DropdownMenu>
                        <DropdownMenu.Target>
                            <ActionIcon
                                aria-label={t('page.savedQueues.queueActions')}
                                className={styles.more}
                                icon="ellipsisHorizontal"
                                ref={more}
                                size={28}
                                variant="subtle"
                            />
                        </DropdownMenu.Target>
                        {dropdown}
                    </DropdownMenu>
                </div>
            )}
        </RowMenus>
    );
};

/**
 * Saved queues as a grid of cards: one column, two from a page width of 520 px, three from
 * 960 px (CSS container queries on the page); the cards past the visible count are not shown,
 * so they are not in the tab order either. The first three arrive. A card is too small to unfold, so
 * what a queue holds opens in one box under them; `scope` tells this grid's box from another's.
 */
export const SavedQueueCards = ({
    activeId,
    entries,
    scope,
}: {
    activeId?: null | string;
    entries: SavedQueue[];
    scope: string;
}) => {
    const serverId = useCurrentServerId();
    const boxKey = pageBoxKey('savedQueue', scope);
    const { propsFor } = useArrival(entries.length > 0);
    const arrivals = useMemo(
        () => entries.slice(0, 3).map((_, index) => propsFor(index)),
        [entries, propsFor],
    );

    if (!serverId || entries.length === 0) {
        return null;
    }

    return (
        <div>
            <div className={styles.grid}>
                {entries.map((entry, index) => (
                    <ContinueListeningCard
                        arrival={arrivals[index]}
                        entry={entry}
                        isActive={entry.id === activeId}
                        key={entry.id}
                        onAsk={(ask, opener) =>
                            pageBoxes.open(boxKey, openerOf(opener), queueBoxView(entry.id, ask))
                        }
                    />
                ))}
            </div>
            <SavedQueueBox boxKey={boxKey} entries={entries} serverId={serverId} />
        </div>
    );
};

/** Continue listening: the live queue first, then the newest. Nothing when there are none. */
export const ContinueListeningRow = () => {
    const serverId = useCurrentServerId();
    const activeId = useHubSavedQueueId();
    const raw = useContinueListening(serverId, 12);

    const entries = useMemo(
        () =>
            raw.slice().sort((a, b) => {
                if (a.id === activeId) return -1;
                if (b.id === activeId) return 1;
                return b.updatedAt - a.updatedAt;
            }),
        [activeId, raw],
    );

    return <SavedQueueCards activeId={activeId} entries={entries} scope="home" />;
};
