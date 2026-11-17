import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './preview-button.module.css';

import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { beginQueueSession } from '/@/renderer/features/player/utils/saved-queue-source';
import {
    usePreviewAvailable,
    useResolvePreview,
} from '/@/renderer/features/preview/hooks/use-preview';
import {
    useClipPlayer,
    useClipProgress,
    useClipsOffered,
} from '/@/renderer/features/preview/use-clip-player';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { Button } from '/@/shared/components/button/button';
import { Icon } from '/@/shared/components/icon/icon';
import { toast } from '/@/shared/components/toast/toast';
import { Play } from '/@/shared/types/types';

/**
 * Hear one track of a record the library does not have.
 *
 * The control is absent — not disabled — when the sidecar is not configured or
 * not reachable, which is the rule every navi-connect surface follows: a page
 * about an unowned album has to look exactly as it did before previews existed
 * whenever this layer is missing.
 *
 * A resolve is a live extractor lookup and takes a couple of seconds, so the
 * spinner is not decoration: without it the row looks inert and gets pressed
 * again, and a second press is a second upstream request for the same track.
 *
 * "Not found" is a normal answer, not an error. Plenty of records have no
 * preview anywhere, and saying so plainly is the honest outcome — the button
 * does not go looking for a near-match to play instead.
 */
interface PreviewButtonProps {
    album?: string;
    artist: string;
    /**
     * The release's own cover, preferred over the one the sidecar returns.
     *
     * The sidecar's `imageUrl` is a **video still**, not a sleeve — it says so
     * itself and calls it a fallback. A caller on an album page already holds
     * the Cover Art Archive URL for that release-group, so a preview queued
     * from here shows the record's artwork rather than a thumbnail of whatever
     * upload matched.
     */
    coverUrl?: string;
    /** Queued after the current track rather than replacing the queue: pressing
     *  preview on an album page should not destroy what is playing. */
    playNext?: boolean;
    /**
     * Clips (stage B): this row's index in the page's track list. Without the full-length preview,
     * and with the hub announcing the clip routes, the control plays the row's 30-second clip on the
     * page's clip player (`ClipPlayerProvider`) instead - never through the queue.
     */
    row?: number;
    title: string;
}

export const PreviewButton = ({
    album,
    artist,
    coverUrl,
    playNext,
    row,
    title,
}: PreviewButtonProps) => {
    const available = usePreviewAvailable();
    const clipsOffered = useClipsOffered();
    const resolvePreview = useResolvePreview();
    const player = usePlayer();
    const [busy, setBusy] = useState(false);

    if (!artist || !title) return null;
    if (!available) {
        return clipsOffered && row !== undefined ? <ClipButton row={row} title={title} /> : null;
    }

    return (
        <ActionIcon
            aria-label={`Preview ${title}`}
            disabled={busy}
            icon="mediaPlay"
            loading={busy}
            onClick={async (event) => {
                event.stopPropagation();
                event.preventDefault();
                setBusy(true);
                const resolved = await resolvePreview({ album, artist, title });
                setBusy(false);
                if (!resolved) {
                    toast.show({ message: `No preview of "${title}" was found.` });
                    return;
                }
                const song = coverUrl ? { ...resolved.song, imageUrl: coverUrl } : resolved.song;
                if (playNext) {
                    player.addToQueueByData([song], Play.NEXT);
                    toast.show({ message: `Preview of "${title}" queued next.` });
                    return;
                }
                // A new listening session, so the saved-queue history gets its
                // own card rather than folding a preview into whatever album was
                // playing. `radio` is the existing kind for a generated,
                // non-library session — see `SavedQueueKind`.
                beginQueueSession('radio', `Preview — ${title}`);
                player.addToQueueByData([song], Play.NOW);
            }}
            size="compact-sm"
            stopsPropagation
            tooltip={{ label: 'Preview this track' }}
            variant="subtle"
        />
    );
};

/**
 * A row's clip control (design §4.2 UI): the row's trailing button, idle, loading, playing (a ring with
 * the clip's progress) or unavailable. It is never disabled, so it keeps focus through every state;
 * a tap on a loading or playing row stops it, a tap on a row that could not check is the retry. Space
 * on it stops a loading or playing clip and goes no further (the app's play/pause hotkey would start
 * the main player instead of giving it back); otherwise Space stays play/pause, as on every button
 * (B-458, owner's ruling).
 */
export const ClipButton = ({ row, title }: { row: number; title: string }) => {
    const { t } = useTranslation();
    const clips = useClipPlayer();
    if (!clips) return null;
    const { phase } = clips.state;
    const mine = clips.state.row === row;
    const active = mine && (phase === 'loading' || phase === 'playing');
    const glyph =
        !mine || phase === 'idle'
            ? 'mediaPlay'
            : phase === 'loading'
              ? 'spinner'
              : phase === 'playing'
                ? 'mediaStop'
                : phase === 'couldNotCheck'
                  ? 'refresh'
                  : 'circleSlash';
    return (
        <ActionIcon
            aria-label={
                active ? t('naviConnect.clips.stop') : t('naviConnect.clips.playOf', { title })
            }
            data-clip-state={mine ? phase : 'idle'}
            onClick={(event) => {
                event.stopPropagation();
                event.preventDefault();
                clips.play(row);
            }}
            onKeyDown={(event) => {
                if (event.key !== ' ' || !active) return;
                event.preventDefault();
                event.stopPropagation();
                clips.play(row);
            }}
            size="compact-sm"
            tooltip={{ label: active ? t('naviConnect.clips.stop') : t('naviConnect.clips.play') }}
            variant="subtle"
        >
            <span className={styles.glyph}>
                {mine && phase === 'playing' && <ClipRing />}
                <Icon animate={glyph === 'spinner' ? 'spin' : undefined} icon={glyph} size="sm" />
            </span>
        </ActionIcon>
    );
};

/** The ring's circumference (r = 10.5). */
const RING = 2 * Math.PI * 10.5;

/** The playing clip's ring: the only part of the page that follows the clip's progress (review Q5). */
const ClipRing = () => {
    const progress = useClipProgress();
    return (
        <svg aria-hidden className={styles.ring} viewBox="0 0 24 24">
            <circle className={styles.ringTrack} cx="12" cy="12" r="10.5" />
            <circle
                className={styles.ringArc}
                cx="12"
                cy="12"
                r="10.5"
                strokeDashoffset={RING * (1 - progress)}
            />
        </svg>
    );
};

/**
 * The album header's Play clips (design §4.1): every row's clip in order, skipping rows with none and
 * stopping on the first that could not be checked; while it runs it is Stop clips. Shown only where
 * the rows offer clips. `size` is the place's own: the gaps box's line holds compact buttons.
 */
export const PlayClipsButton = ({ size }: { size?: 'compact-sm' } = {}) => {
    const { t } = useTranslation();
    const clips = useClipPlayer();
    const offered = useClipsOffered();
    if (!clips || !offered || clips.count === 0) return null;
    const { phase, walk } = clips.state;
    const running = !!walk && (phase === 'loading' || phase === 'playing');
    return (
        <Button
            data-play-clips={running ? 'running' : ''}
            leftSection={<Icon icon={running ? 'mediaStop' : 'mediaPlay'} />}
            onClick={clips.playAll}
            size={size}
            variant="default"
        >
            {running ? t('naviConnect.clips.stopAll') : t('naviConnect.clips.playAll')}
        </Button>
    );
};
