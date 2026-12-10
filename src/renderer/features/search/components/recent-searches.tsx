import { useTranslation } from 'react-i18next';

import styles from './search-page.module.css';

import { RECENT_SHOWN, removeRecent } from '/@/renderer/features/search/model/recent';
import { useAppStore, useAppStoreActions } from '/@/renderer/store';
import { Icon } from '/@/shared/components/icon/icon';

/** The empty search page: the last few things looked for. A click fills the field and runs it. */
export const RecentSearches = ({ onPick }: { onPick: (query: string) => void }) => {
    const { t } = useTranslation();
    const recents = useAppStore((s) => s.recentSearches);
    const { setRecentSearches } = useAppStoreActions();
    const shown = recents.slice(0, RECENT_SHOWN);

    if (shown.length === 0) {
        return <div className={styles.empty}>{t('naviConnect.search.emptyPage')}</div>;
    }

    return (
        <div className={styles.group}>
            <div className={styles.recentHeader}>
                <span className={styles.groupTitle}>{t('naviConnect.search.recent')}</span>
                <button
                    className={styles.linkButton}
                    onClick={() => setRecentSearches([])}
                    type="button"
                >
                    {t('naviConnect.search.clearAll')}
                </button>
            </div>
            {shown.map((q) => (
                <div className={styles.recentRow} key={q} onClick={() => onPick(q)} role="button">
                    <span>{q}</span>
                    <button
                        aria-label={t('naviConnect.search.removeRecent', { query: q })}
                        className={styles.linkButton}
                        onClick={(e) => {
                            e.stopPropagation();
                            setRecentSearches(removeRecent(recents, q));
                        }}
                        type="button"
                    >
                        <Icon icon="x" size="sm" />
                    </button>
                </div>
            ))}
        </div>
    );
};
