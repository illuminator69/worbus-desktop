import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './album-match-preview.module.css';

import {
    previewCounts,
    slotLabel,
    summarizePreview,
} from '/@/renderer/features/lbbot/utils/album-override';
import { TuckedFold } from '/@/renderer/features/page-box/page-box';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Stack } from '/@/shared/components/stack/stack';
import { Text } from '/@/shared/components/text/text';
import { LbBotPreview } from '/@/shared/types/lbbot-types';

/** The release as lb-bot read it, in one line. */
export const releaseLine = (release: LbBotPreview['release']): string =>
    [
        [release.title, release.disambiguation ? `(${release.disambiguation})` : '']
            .filter(Boolean)
            .join(' '),
        release.year,
        release.country,
        release.format,
        release.trackCount > 0 ? `${release.trackCount} tracks` : '',
        release.discCount > 1 ? `${release.discCount} discs` : '',
    ]
        .filter(Boolean)
        .join(' · ');

/**
 * What an apply would do to the album's files. The counts and the files with no place are always on the screen, since they are what Apply is decided on; the file by file list is folded.
 */
export const AlbumMatchPreview = ({
    pasted,
    preview,
}: {
    /** Not one of the listed editions, whose cards name them. */
    pasted: boolean;
    preview: LbBotPreview;
}) => {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const [showAll, setShowAll] = useState(false);
    const summary = summarizePreview(preview);
    // The disc only when there is more than one: "1-02" on a single-disc album is noise.
    const multiDisc =
        preview.release.discCount > 1 ||
        preview.files.some((file) => file.from.disc > 1 || (file.to?.disc ?? 0) > 1);
    const rows = showAll
        ? preview.files
        : preview.files.filter((file) => file.to === null || file.changed);
    return (
        <Stack gap="xs">
            {pasted && <Text size="sm">{releaseLine(preview.release)}</Text>}
            <Group gap="xs">
                <Text isMuted size="sm">
                    {previewCounts(summary).join(' · ')}
                </Text>
                <Button
                    aria-expanded={open}
                    onClick={() => setOpen((value) => !value)}
                    size="compact-xs"
                    variant="subtle"
                >
                    {t(
                        open
                            ? 'naviConnect.matchBox.hideChanges'
                            : 'naviConnect.matchBox.showChanges',
                    )}
                </Button>
            </Group>
            {summary.noSlot > 0 && (
                <Text data-match-no-place="" size="sm">
                    Files with no place on this release are left untouched. Navidrome will then list
                    them as an album of their own.
                </Text>
            )}
            <TuckedFold gap="var(--theme-spacing-xs)" name="match-changes" open={open}>
                <Stack gap="xs">
                    <div className={styles.table}>
                        {rows.map((file, index) => {
                            // A file that is already right is dimmed; a change or a file with
                            // no place stays at full strength.
                            const dim = file.to !== null && !file.changed ? styles.dim : undefined;
                            return (
                                <div
                                    key={`${file.from.disc}-${file.from.track}-${file.from.title}-${index}`}
                                    style={{ display: 'contents' }}
                                >
                                    <span className={dim}>{slotLabel(file.from, multiDisc)}</span>
                                    <span className={dim}>→</span>
                                    <span className={dim}>
                                        {file.to
                                            ? slotLabel(file.to, multiDisc)
                                            : 'no place on this release, left as is'}
                                    </span>
                                    <span className={styles.dim}>{file.basis}</span>
                                </div>
                            );
                        })}
                    </div>
                    {summary.unchanged > 0 && (
                        <Group gap="xs">
                            <Text isMuted size="xs">
                                {showAll
                                    ? `Showing all ${summary.total} files.`
                                    : `${summary.unchanged} files already match and are not shown.`}
                            </Text>
                            <Button
                                onClick={() => setShowAll((value) => !value)}
                                size="compact-xs"
                                variant="subtle"
                            >
                                {showAll ? 'Hide unchanged' : 'Show all'}
                            </Button>
                        </Group>
                    )}
                    {preview.missing.length > 0 && (
                        <Text isMuted size="xs">
                            No file for:{' '}
                            {preview.missing.map((slot) => slotLabel(slot, multiDisc)).join('; ')}
                        </Text>
                    )}
                </Stack>
            </TuckedFold>
        </Stack>
    );
};
