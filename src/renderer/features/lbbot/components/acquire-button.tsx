import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import {
    AcquireOutcome,
    useAcquireAlbum,
    useLbBotDownloadsShown,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';
import {
    useActiveFillsStore,
    useTileFill,
} from '/@/renderer/features/lbbot/stores/active-fills.store';
import { AppRoute } from '/@/renderer/router/routes';
import { openAppPath } from '/@/renderer/utils/open-app-path';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { toast } from '/@/shared/components/toast/toast';
import { isLbRefusal } from '/@/shared/utils/lbbot-failure';

/**
 * One gesture to fetch a release the library doesn't have — and the one place
 * that decides when one gesture is honest.
 *
 * The blind version of this existed once and was removed: it fetched the wrong
 * record for a self-titled album, where every candidate folder's name looks
 * plausible, and nothing before or after the fact said so. `useAcquireAlbum`
 * keeps that review and only skips the picker when there is nothing left to
 * decide; everything else lands here as a `review` outcome and opens the picker
 * the tap would otherwise have bypassed.
 *
 * The spinner is not decoration. `/lb/album/sources` is a live slskd fan-out
 * taking 30-90s, and until the download is actually posted the fill ledger has
 * nothing to show — so without this the tile looks inert for a minute and gets
 * tapped again. A minute is also long enough to go elsewhere: once this button is gone, the answer is
 * a message with a way to the album, and never takes the person away from where they went.
 */

/** Why the picker opened instead, in the user's terms. */
const REVIEW_MESSAGE: Record<Extract<AcquireOutcome, { kind: 'review' }>['reason'], string> = {
    incomplete: "The best source is missing tracks. Here's the full list.",
    noSources: 'Nobody is sharing this one right now.',
    otherVersions:
        "The best source's files are named as other versions of the album's tracks. Have a look.",
    unavailable: "Your Worbus Server didn't answer.",
    uncertainMatch: 'The best source may not be the right record. Have a look.',
    unverifiedArtist: "The artist on the best source couldn't be checked. Have a look.",
    wrongFormat: "The best source isn't lossless. Here's what is on offer.",
};

interface AcquireButtonProps {
    /** The album's page, opened whenever one tap is not enough to answer honestly. */
    albumPath: null | string;
    artist?: string;
    className?: string;
    rgid: string;
    title?: string;
}

export const AcquireButton = ({
    albumPath,
    artist,
    className,
    rgid,
    title,
}: AcquireButtonProps) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const acquire = useAcquireAlbum();
    // Pressed on any tile of this release and not answered yet; then the tile's pill has its state.
    const asking = useActiveFillsStore((state) => !!state.asking[rgid]);
    const fill = useTileFill(rgid);
    const running = !asking && !!fill && (fill.running || fill.landed);
    // Worbus P1: with downloading off there is nothing to get; the tile keeps its pill.
    const downloadsShown = useLbBotDownloadsShown();

    const here = useRef(true);
    useEffect(() => {
        here.current = true;
        return () => {
            here.current = false;
        };
    }, []);

    if (!downloadsShown) return null;

    const review = (message: string, type?: 'error') => {
        if (here.current) {
            toast.show({ message, type });
            if (albumPath) navigate(albumPath);
            return;
        }
        toast.show({
            action: albumPath
                ? {
                      label: t('naviConnect.messages.openAlbum'),
                      onClick: () => openAppPath(albumPath),
                  }
                : undefined,
            // Said on another page, it names the album it is about.
            message: title ? `${title}: ${message}` : message,
            type,
        });
    };

    return (
        <ActionIcon
            aria-label={`Get ${title || 'this album'}`}
            className={className}
            disabled={asking || running}
            icon="download"
            onClick={async (event) => {
                // The tile behind this is a link to the album's own page; a tap
                // on the control is not a tap on the tile.
                event.stopPropagation();
                event.preventDefault();
                const outcome = await acquire({ artist, rgid, title });
                if (outcome.kind === 'running') return;
                // A stale "on" answered by a 409: the button goes with the mode; said once, plainly.
                if (outcome.kind === 'off') {
                    toast.show({ message: t('naviConnect.albumPage.downloadsOff') });
                    return;
                }
                if (outcome.kind === 'review') {
                    review(REVIEW_MESSAGE[outcome.reason]);
                    return;
                }
                if (!outcome.result.ok) {
                    // Worbus P2: a refusal (admin_only, lbbot_too_old) hides the button through
                    // its gate; it is not an error to toast.
                    if (isLbRefusal(outcome.result.code)) return;
                    review(outcome.result.error || 'Your Worbus Server refused that.', 'error');
                    return;
                }
                // Name the format. Quality is a *ranking* term upstream, not a
                // filter, so "what am I actually getting" is a real question and
                // the source row is normally where it gets answered.
                const name = title || t('entity.album', { count: 1 });
                toast.success({
                    action: {
                        label: t('naviConnect.messages.openDownloads'),
                        onClick: () => openAppPath(AppRoute.DOWNLOADS),
                    },
                    message: outcome.format
                        ? t('naviConnect.messages.started', {
                              format: outcome.format,
                              name,
                              peer: outcome.peer,
                          })
                        : t('naviConnect.messages.startedNoFormat', { name, peer: outcome.peer }),
                });
            }}
            size="compact-sm"
            stopsPropagation
            // Out of sight, in its place: the tile's word says the rest, and beside a row's words nothing
            // moves. While asking it still takes the pointer, so a double press does not open the tile.
            style={asking ? { opacity: 0 } : running ? { visibility: 'hidden' } : undefined}
            tooltip={{ label: 'Get this album' }}
            variant="subtle"
        />
    );
};
