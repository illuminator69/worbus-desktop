import { type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './scan.module.css';

import { RescanControl } from '/@/renderer/features/discography/components/rescan-control';
import { type ArtistScan } from '/@/renderer/features/discography/hooks/use-artist-scan';
import { useServerAway } from '/@/renderer/features/lbbot/hooks/use-server-away';
import { openerOf, usePageBoxOpen } from '/@/renderer/features/page-box/page-box';
import { pageBoxes } from '/@/renderer/features/page-box/page-boxes';
import { Button } from '/@/shared/components/button/button';
import { Icon } from '/@/shared/components/icon/icon';

/**
 * The scan's one line with its two buttons at the right end (Rescan, and Fix match for a wrong or
 * missing MusicBrainz artist), and while it runs the bar under them: determinate with lb-bot's counts
 * ("6 of 10 done", Worbus P1), else indeterminate (no value: the length is unknown). The block's
 * height does not change between phases (the bar's track is always there and the line keeps room for
 * two lines), so a scan starting or landing never moves the tiles below.
 */
export const ScanBar = ({
    control,
    line,
    match,
    scan,
}: {
    /** In Rescan's place, on the artist page; null for no control. */
    control?: ReactNode;
    /** In the scan's own sentence's place, on the artist page. */
    line?: string;
    /** The artist match box's key; null where a match cannot be set. */
    match: null | string;
    scan: ArtistScan;
}) => {
    const { t } = useTranslation();
    if (!scan.line && !match && scan.phase === 'unavailable') return null;
    // The caller's own sentence is no failure, whatever the last scan did.
    const failed = scan.phase === 'failed' && line === undefined;
    const running = scan.phase === 'running';
    return (
        <div className={styles.status} data-scan-status={scan.phase} data-steady={!failed}>
            <div className={styles.row}>
                <div className={styles.room}>
                    <p
                        className={styles.line}
                        data-tone={failed ? 'failed' : undefined}
                        role={failed ? 'alert' : undefined}
                    >
                        {failed && <Icon icon="warn" />}
                        {line ??
                            (running && scan.counts
                                ? `${scan.counts.text} · ${scan.line}`
                                : scan.line)}
                    </p>
                </div>
                <div className={styles.controls}>
                    {control === undefined ? <RescanControl scan={scan} /> : control}
                    {match && <FixMatch available={scan.available} boxKey={match} />}
                </div>
            </div>
            {running ? (
                <div
                    aria-label={scan.counts?.text ?? t('naviConnect.discography.scan.barLabel')}
                    aria-valuemax={scan.counts ? 100 : undefined}
                    aria-valuemin={scan.counts ? 0 : undefined}
                    aria-valuenow={scan.counts ? Math.round(scan.counts.fraction * 100) : undefined}
                    className={styles.bar}
                    data-scan-bar=""
                    role="progressbar"
                >
                    {scan.counts ? (
                        <i
                            className={styles.barFill}
                            data-determinate="true"
                            style={{ width: `${scan.counts.fraction * 100}%` }}
                        />
                    ) : (
                        <i className={styles.barFill} />
                    )}
                </div>
            ) : (
                <div aria-hidden="true" className={styles.bar} data-hidden="true" />
            )}
        </div>
    );
};

const FixMatch = ({ available, boxKey }: { available: boolean; boxKey: string }) => {
    const { t } = useTranslation();
    const away = useServerAway();
    const open = usePageBoxOpen(boxKey);
    return (
        <Button
            aria-expanded={open}
            data-fix-match=""
            disabled={!available && !open}
            leftSection={<Icon icon="brandMusicBrainz" />}
            onClick={(event) =>
                open
                    ? pageBoxes.close(boxKey)
                    : pageBoxes.open(boxKey, openerOf(event.currentTarget))
            }
            size="compact-sm"
            title={!available && away ? `${away}.` : undefined}
            variant="default"
        >
            {t('naviConnect.matchBox.fixMatch')}
        </Button>
    );
};
