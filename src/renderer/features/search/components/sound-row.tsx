import { useTranslation } from 'react-i18next';

import styles from './sound-row.module.css';

import { useClapProbe } from '/@/renderer/features/search/hooks/use-clap-probe';
import { type ClapReason, soundRowShown } from '/@/renderer/features/search/model/clap-reason';
import { optionId } from '/@/renderer/features/search/model/panel-keys';
import { Icon } from '/@/shared/components/icon/icon';

const REASON_KEY: Record<Exclude<ClapReason, 'not-configured' | 'ok'>, string> = {
    'clap-off': 'naviConnect.search.soundOff',
    'hub-unreachable': 'naviConnect.search.soundHubDown',
    'not-analyzed': 'naviConnect.search.soundNotAnalyzed',
    unreachable: 'naviConnect.search.soundUnreachable',
};

/** Whether the row is on screen (and so reachable by keyboard): after the probe answered, and set up. */
export const useSoundRowShown = (): boolean => soundRowShown(useClapProbe().data?.reason);

/**
 * "Search by sound: “q”", pinned above the panel's footer and first on the page's All. When AudioMuse is
 * set up but cannot answer, the row says why (two lines when it must) and "Check again" asks again.
 */
export const SoundRow = ({
    highlighted,
    onOpen,
    query,
    standalone,
}: {
    highlighted?: boolean;
    onOpen: () => void;
    query: string;
    /** On the search page, outside the panel's one highlight: a button with its own hover. */
    standalone?: boolean;
}) => {
    const { t } = useTranslation();
    const probe = useClapProbe();
    const reason = probe.data?.reason;
    if (!soundRowShown(reason)) return null;
    const usable = reason === 'ok';
    const act = usable ? onOpen : () => void probe.refetch();

    return (
        <div
            aria-selected={standalone ? undefined : !!highlighted}
            className={styles.row}
            data-highlighted={highlighted}
            data-standalone={standalone ? 'true' : undefined}
            data-usable={usable}
            id={standalone ? undefined : optionId('sound')}
            onClick={act}
            onKeyDown={
                standalone
                    ? (e) => {
                          if (
                              e.target === e.currentTarget &&
                              (e.key === 'Enter' || e.key === ' ')
                          ) {
                              e.preventDefault();
                              act();
                          }
                      }
                    : undefined
            }
            role={standalone ? 'button' : 'option'}
            tabIndex={standalone ? 0 : undefined}
        >
            <span className={styles.icon}>
                <Icon icon="mediaPlay" size="md" />
            </span>
            <span className={styles.text}>
                <span className={styles.title}>
                    {t('naviConnect.search.soundRow', { query: query.trim() })}
                </span>
                <span className={styles.sub}>
                    {usable
                        ? t('naviConnect.search.soundSub')
                        : t(REASON_KEY[reason as keyof typeof REASON_KEY])}
                </span>
            </span>
            {!usable && (
                <button
                    className={styles.again}
                    onClick={(e) => {
                        e.stopPropagation();
                        void probe.refetch();
                    }}
                    type="button"
                >
                    {t('naviConnect.search.soundCheckAgain')}
                </button>
            )}
        </div>
    );
};
