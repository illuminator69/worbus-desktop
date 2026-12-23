import { useState } from 'react';
import { generatePath, useNavigate } from 'react-router';

import { type GapBoxLocationState } from '/@/renderer/features/lbbot/components/gap-box';
import { FillButton, offeredButtons } from '/@/renderer/features/lbbot/fill-vocabulary';
import { serverPagePath } from '/@/renderer/features/lbbot/hooks/fill-announce-logic';
import {
    allowMp3AndRetry,
    cancelFill,
    downloadAnywayFill,
    downloadsShownNow,
    retryFill,
    useLbBotDownloadsShown,
    useWishlistActions,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { useServerPage } from '/@/renderer/features/lbbot/hooks/use-server-page';
import {
    type FillOutcome,
    LedgerRow,
    useActiveFillsActions,
} from '/@/renderer/features/lbbot/stores/active-fills.store';
import {
    DOWNLOAD_ANYWAY,
    downloadAnywayAnswer,
} from '/@/renderer/features/lbbot/utils/album-download';
import { keptAsk } from '/@/renderer/features/lbbot/utils/download-anyway-request';
import { libraryAlbumPath } from '/@/renderer/features/lbbot/utils/external-paths';
import { AppRoute } from '/@/renderer/router/routes';
import { toast } from '/@/shared/components/toast/toast';

/** The words on each button, the same on the Downloads page and in the album page's request box. */
export const FILL_BUTTON_LABEL: Record<FillButton, string> = {
    allowMp3: 'Allow MP3 and retry',
    cancel: 'Cancel',
    dismiss: 'Dismiss',
    downloadAnyway: DOWNLOAD_ANYWAY.action,
    openAlbum: 'Open album',
    openServerPage: 'Sort it out',
    retry: 'Retry',
    tryAnother: 'Try another source',
    wishlist: 'Add to wishlist',
};

/** A download waiting on a pick opens its album with the gaps box on the sources. */
export const openAlbumState = (outcome: FillOutcome): GapBoxLocationState | undefined =>
    outcome === 'needsPick' ? { lbGapView: 'sources' } : undefined;

/**
 * What each of `describeFill`'s buttons does for one ledger row (F7 Task 7): one set of actions for
 * the Downloads page and the request box, so one row offers the same buttons doing the same thing in
 * both. Delegation only: every decision about which buttons exist is `describeFill`'s.
 */
export const useFillActions = (row: LedgerRow) => {
    const { dismiss } = useActiveFillsActions();
    const { add: addToWishlist } = useWishlistActions();
    const navigate = useNavigate();
    const [busy, setBusy] = useState(false);
    // Worbus P1: while downloading is off a ledger row is read-only history - no Retry, Cancel or
    // MP3 opt-in (Open album, Add to wishlist and Dismiss stay).
    const downloadsShown = useLbBotDownloadsShown();
    const serverPage = useServerPage()(serverPagePath(row));

    // B-650 (C-8): "Download it anyway…" asks where it was pressed. The question is about the row as
    // it stood then: a row that has changed since, or downloading turned off, drops it.
    const [askedOf, setAskedOf] = useState('');
    const stands = JSON.stringify([
        row.key,
        row.state,
        row.settled,
        row.outcome,
        row.forceable,
        row.reason,
    ]);
    const kept = keptAsk(askedOf, stands, downloadsShown);
    if (kept !== askedOf) setAskedOf(kept);
    const asking = !!kept;

    const call = async (action: () => Promise<boolean>) => {
        setBusy(true);
        const ok = await action();
        setBusy(false);
        // A refusal because downloading turned out to be off is not an error: the buttons go.
        // Every action here applies its answer's refusal itself before resolving
        // (`applyLbBotRefusal`), so the mode is already off when this reads it, whether or not the
        // `lbbot-refusal` event has arrived yet.
        // Worbus P2: the same for a role the user turned out not to have (admin_only lowers the
        // flag before this reads it): the buttons go, without an error.
        if (!ok && downloadsShownNow()) {
            toast.error({ message: 'lb-bot would not take that request.' });
        }
    };

    // The answer in its own words (C-8): lb-bot's sentence for a refusal (409 `force_stale`
    // included), and never a claim about filing when the server did not take the request.
    const downloadAnyway = async () => {
        setBusy(true);
        const result = await downloadAnywayFill(row);
        setBusy(false);
        if (!result) return;
        const answer = downloadAnywayAnswer({
            code: result.code,
            echo: result.overruleNames,
            error: result.error,
            existing: result.existing,
            ok: result.ok,
        });
        if (answer.kind === 'refused') {
            if (downloadsShownNow()) toast.error({ message: answer.text });
        } else if (answer.text) {
            toast.show({ message: answer.text });
        }
    };

    const actions: Record<FillButton, () => void> = {
        allowMp3: () =>
            void call(() =>
                allowMp3AndRetry({ groupId: row.groupId, isGap: row.isGap, key: row.key }),
            ),
        cancel: () => void call(() => cancelFill(row)),
        dismiss: () => dismiss(row.key),
        // B-650 (C-8): the one question, then C-1's second shape.
        downloadAnyway: () => setAskedOf(stands),
        openAlbum: () => {
            const path = row.albumId
                ? libraryAlbumPath(row.albumId)
                : row.rgid && generatePath(AppRoute.EXTERNAL_ALBUM_DETAIL, { rgid: row.rgid });
            if (path) navigate(path, { state: openAlbumState(row.outcome) });
        },
        openServerPage: () => {
            if (serverPage) window.open(serverPage, '_blank');
        },
        retry: () => void call(() => retryFill({ isGap: row.isGap, key: row.key })),
        tryAnother: () => void call(() => retryFill(row, { anotherSource: true })),
        // Dismissed once it is on the list: the wishlist is where it lives from here.
        wishlist: () =>
            void call(async () => {
                const ok = await addToWishlist({
                    artist: row.artist,
                    rgid: row.rgid,
                    title: row.album,
                });
                if (ok) dismiss(row.key);
                return ok;
            }),
    };

    return {
        /** The question to draw in place of the buttons while it is asked. */
        anywayAsk: asking
            ? {
                  cancel: () => setAskedOf(''),
                  confirm: () => {
                      setAskedOf('');
                      void downloadAnyway();
                  },
              }
            : null,
        busy,
        label: (button: FillButton) => FILL_BUTTON_LABEL[button],
        run: (button: FillButton) => actions[button](),
        /** Whether the server's page of this row can be opened from here (`describeFill`). */
        serverPage: !!serverPage,
        /** `describeFill`'s buttons as offered now (`offeredButtons`). */
        shown: (buttons: FillButton[]): FillButton[] =>
            offeredButtons(buttons, downloadsShown, !!serverPage),
    };
};
