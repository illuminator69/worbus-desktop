import { useTranslation } from 'react-i18next';

import styles from './scan.module.css';

import { type ArtistScan } from '/@/renderer/features/discography/hooks/use-artist-scan';
import { useServerAway } from '/@/renderer/features/lbbot/hooks/use-server-away';
import { Button } from '/@/shared/components/button/button';
import { Icon } from '/@/shared/components/icon/icon';

/** The one Rescan control, at the right end of the scan's line; its words are the scan's phase. */
export const RescanControl = ({ scan }: { scan: ArtistScan }) => {
    const { t } = useTranslation();
    const away = useServerAway();
    if (scan.phase === 'unavailable') return null;
    const running = scan.phase === 'running';
    const disabled = running || !scan.scannable || !scan.available;
    const label = t(
        `naviConnect.discography.scan.control.${
            scan.phase === 'never' && !scan.owned ? 'neverNotOwned' : scan.phase
        }`,
    );
    return (
        <Button
            aria-disabled={disabled}
            className={styles.control}
            data-rescan=""
            data-scan-phase={scan.phase}
            leftSection={
                running ? (
                    <span aria-hidden="true" className={styles.spin} />
                ) : (
                    <Icon icon={scan.phase === 'never' ? 'search' : 'refresh'} />
                )
            }
            onClick={disabled ? undefined : scan.start}
            size="compact-sm"
            title={
                !scan.scannable
                    ? t('naviConnect.discography.scan.unscannable')
                    : !scan.available && away
                      ? `${away}.`
                      : undefined
            }
            variant={scan.phase === 'never' ? 'filled' : 'default'}
        >
            {label}
        </Button>
    );
};
