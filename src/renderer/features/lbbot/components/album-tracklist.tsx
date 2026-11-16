import { useTranslation } from 'react-i18next';

import styles from './not-owned-album.module.css';

import { ReleasePill } from '/@/renderer/features/discography/components/release-pill';
import { type AlbumRequest } from '/@/renderer/features/lbbot/hooks/use-album-request';
import { caaCoverUrl } from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { PreviewButton } from '/@/renderer/features/preview/components/preview-button';
import { useClipPlayer, useClipsOffered } from '/@/renderer/features/preview/use-clip-player';
import { Button } from '/@/shared/components/button/button';
import { SegmentedControl } from '/@/shared/components/segmented-control/segmented-control';
import { Select } from '/@/shared/components/select/select';
import { Skeleton } from '/@/shared/components/skeleton/skeleton';

/**
 * A choice between a release's versions or editions: up to three as a segmented control, more as a
 * Select (a sideways-scrolling bar hid editions you could not see existed).
 */
export const EditionPicker = ({
    kind,
    onChange,
    options,
    value,
}: {
    kind: 'edition' | 'version';
    onChange: (index: number) => void;
    options: string[];
    value: number;
}) => {
    const { t } = useTranslation();
    const label = kind === 'version' ? t('common.version') : t('naviConnect.missingAlbum.edition');
    const data = options.map((option, index) => ({ label: option, value: String(index) }));
    if (options.length <= 3) {
        return (
            <SegmentedControl
                aria-label={label}
                data={data}
                fullWidth
                onChange={(next) => onChange(Number(next))}
                size="xs"
                value={String(value)}
            />
        );
    }
    return (
        <Select
            aria-label={label}
            data={data}
            onChange={(next) => next !== null && onChange(Number(next))}
            value={String(value)}
        />
    );
};

/**
 * The tracklist of an album the library does not have, from MusicBrainz (board AlbumUnowned): the
 * edition picker at its head (the tracklist and the source search both follow it), then the tracks
 * with a Missing pill. No play controls; a preview only when that feature is on.
 */
export const AlbumTracklist = ({
    artist,
    request,
    rgid,
}: {
    artist: string;
    request: AlbumRequest;
    rgid: string;
}) => {
    const { t } = useTranslation();
    const { releasesQuery, tracklistQuery, variant, variants } = request;
    const tracks = tracklistQuery.data?.tracks ?? [];
    // Clips: the one row a clip's outcome is about says it after its title, on the title's own line, so
    // the title never moves (review Q6), and the page's live region says it aloud (review Q7).
    const clips = useClipPlayer();
    const clipsOffered = useClipsOffered();
    const outcomeRow = clips?.state.row ?? null;
    const outcome =
        clips?.state.phase === 'none' ||
        clips?.state.phase === 'couldNotCheck' ||
        clips?.state.phase === 'failed'
            ? t(`naviConnect.clips.${clips.state.phase}`)
            : '';
    const outcomeTitle = outcomeRow === null ? '' : (tracks[outcomeRow]?.title ?? '');
    const announced = outcome && outcomeTitle ? `${outcomeTitle}: ${outcome}` : '';
    return (
        <section data-album-tracklist="">
            <h2 className={styles.label}>{t('naviConnect.albumPage.tracklist')}</h2>
            {/* Always mounted, so a screen reader hears each outcome as it changes (review Q7). */}
            <div aria-live="polite" className={styles.visuallyHidden} data-clip-announce="">
                {announced}
            </div>
            <div className={styles.pickers}>
                {releasesQuery.isLoading && <Skeleton height={30} />}
                {!releasesQuery.isLoading && !releasesQuery.data && (
                    <div>
                        <p className={styles.muted}>{t('naviConnect.albumPage.editionsUnread')}</p>
                        <Button
                            mt={6}
                            onClick={() => void releasesQuery.refetch()}
                            size="compact-sm"
                            variant="default"
                        >
                            {t('naviConnect.albumPage.tryAgain')}
                        </Button>
                    </div>
                )}
                {variants.length > 1 && (
                    <EditionPicker
                        kind="version"
                        onChange={request.setVariantIndex}
                        options={variants.map((v) =>
                            [v.title, v.disambiguation].filter(Boolean).join(' · '),
                        )}
                        value={request.variantIndex}
                    />
                )}
                {request.editions.length > 1 && (
                    <EditionPicker
                        kind="edition"
                        onChange={request.setEditionIndex}
                        options={request.editions.map((e) => e.label)}
                        value={request.editionIndex}
                    />
                )}
            </div>
            {tracklistQuery.isLoading ? (
                <>
                    <div className={styles.ghost} />
                    <div className={styles.ghost} />
                    <div className={styles.ghost} />
                </>
            ) : (
                <>
                    {tracks.map((track, index) => (
                        <div
                            className={styles.track}
                            data-clip-row={index}
                            key={`${track.position}-${track.title}`}
                        >
                            <span className={styles.trackNumber}>{track.position}</span>
                            <span className={styles.trackCell}>
                                <span className={styles.trackTitle}>{track.title}</span>
                                {outcome && outcomeRow === index && (
                                    <span className={styles.clipOutcome} data-clip-outcome="">
                                        {outcome}
                                    </span>
                                )}
                            </span>
                            <PreviewButton
                                album={variant?.title || ''}
                                artist={releasesQuery.data?.artist || artist}
                                coverUrl={variant?.coverUrl || caaCoverUrl(rgid)}
                                row={index}
                                title={track.title}
                            />
                            <ReleasePill tone="missing">
                                {t('naviConnect.discography.pill.missing')}
                            </ReleasePill>
                        </div>
                    ))}
                    {clipsOffered && tracks.length > 0 && (
                        <p className={styles.clipsSource} data-clips-source="">
                            {t('naviConnect.clips.source')}
                        </p>
                    )}
                    {tracklistQuery.data && tracks.length === 0 && (
                        <p className={styles.muted}>{t('naviConnect.albumPage.noTracklist')}</p>
                    )}
                    {tracklistQuery.data === null && (
                        <div data-tracklist-unread="">
                            <p className={styles.muted}>
                                {t('naviConnect.albumPage.tracklistUnread')}
                            </p>
                            <Button
                                mt={6}
                                onClick={() => void tracklistQuery.refetch()}
                                size="compact-sm"
                                variant="default"
                            >
                                {t('naviConnect.albumPage.tryAgain')}
                            </Button>
                        </div>
                    )}
                </>
            )}
        </section>
    );
};
