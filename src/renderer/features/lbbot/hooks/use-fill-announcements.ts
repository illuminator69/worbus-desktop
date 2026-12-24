import isElectron from 'is-electron';
import { useEffect, useRef } from 'react';

import i18n from '/@/i18n/i18n';
import {
    announcementKindFor,
    announcementTargetFor,
    type AnnounceRow,
    type AnnounceTarget,
} from '/@/renderer/features/lbbot/hooks/fill-announce-logic';
import { useServerPage } from '/@/renderer/features/lbbot/hooks/use-server-page';
import {
    FillOutcome,
    useActiveFillsStore,
} from '/@/renderer/features/lbbot/stores/active-fills.store';
import {
    externalAlbumPathFor,
    libraryAlbumPath,
} from '/@/renderer/features/lbbot/utils/external-paths';
import { AppRoute } from '/@/renderer/router/routes';
import { openAppPath } from '/@/renderer/utils/open-app-path';
import { toast } from '/@/shared/components/toast/toast';

const lbBot = isElectron() ? window.api.lbBot : null;

/** Is this library album's own page the one on screen? */
const onAlbumPage = (albumId: string | undefined): boolean =>
    !!albumId && window.location.hash.split('?')[0] === `#${libraryAlbumPath(albumId)}`;

/** The message's button for its target; none where there is nothing to open. */
const openerFor = (
    target: AnnounceTarget | null,
    row: { album?: string; artist?: string },
    serverPage: (path: string) => null | string,
): undefined | { label: string; onClick: () => void } => {
    switch (target?.kind) {
        case 'albumPage':
            return {
                label: i18n.t('naviConnect.messages.openAlbum'),
                onClick: () =>
                    openAppPath(
                        externalAlbumPathFor({
                            artist: row.artist,
                            rgid: target.rgid,
                            title: row.album,
                        }),
                    ),
            };
        case 'downloads':
            return {
                label: i18n.t('naviConnect.messages.openDownloads'),
                onClick: () => openAppPath(AppRoute.DOWNLOADS),
            };
        case 'libraryAlbum':
            return {
                label: i18n.t('naviConnect.messages.openAlbum'),
                onClick: () => openAppPath(libraryAlbumPath(target.albumId)),
            };
        case 'server': {
            const url = serverPage(target.path);
            return url
                ? {
                      label: i18n.t('naviConnect.messages.sortItOut'),
                      onClick: () => window.open(url, '_blank'),
                  }
                : undefined;
        }
        default:
            return undefined;
    }
};

/**
 * navi-connect: say something when a fill finishes, wherever the user happens to be.
 *
 * Mounted once, at the app root, and driven off the ledger rather than off a poll —
 * which is what makes it fire exactly once. A fill is watched by the artist page and
 * possibly by an open modal at the same time, so announcing from either of those
 * would double up; the *transition to settled* happens in one place, in the store.
 *
 * Only the outcomes worth interrupting for: `cancelled` is something the person just did, and
 * `gaveUp` means we stopped tracking, not that anything happened. A gap waiting for a source
 * (`needsPick`) says so once as the wait begins, unless its album's page, which shows the sources,
 * is the one on screen.
 */
export const useFillAnnouncements = () => {
    // What each row's outcome was last time we looked. Seeded from the first
    // snapshot rather than empty, so rehydrating a week of finished rows at startup
    // does not announce all of them.
    const seen = useRef<Map<string, FillOutcome> | null>(null);
    // lb-bot's own web UI, for the "needs sorting out" link — read through a ref
    // so the effect below (mounted once, `[]` deps) always sees the latest value
    // rather than whatever it was at mount.
    const serverPage = useServerPage();
    const serverPageRef = useRef(serverPage);
    serverPageRef.current = serverPage;

    useEffect(() => {
        const snapshot = (): Map<string, FillOutcome> => {
            const { fills, gaps } = useActiveFillsStore.getState();
            const map = new Map<string, FillOutcome>();
            for (const fill of Object.values(fills)) {
                map.set(fill.rgid, fill.outcome ?? (fill.settled ? 'gaveUp' : 'running'));
            }
            for (const gap of Object.values(gaps)) {
                map.set(gap.groupId, gap.outcome ?? (gap.settled ? 'gaveUp' : 'running'));
            }
            return map;
        };

        seen.current = snapshot();

        return useActiveFillsStore.subscribe((state) => {
            const previous = seen.current ?? new Map();
            const rows = [
                // Tagged with its origin explicitly: `announcementTargetFor`
                // needs to tell a gap from an album fill, and `'groupId' in row`
                // cannot do that: `ActiveFill.groupId` exists on the type too,
                // it just means something else (B-026 final review).
                ...Object.values(state.fills).map((f) => ({
                    ...f,
                    isGap: false as const,
                    key: f.rgid,
                })),
                ...Object.values(state.gaps).map((g) => ({
                    ...g,
                    isGap: true as const,
                    key: g.groupId,
                })),
            ];
            const next = new Map<string, FillOutcome>();

            for (const row of rows) {
                const outcome = row.outcome ?? (row.settled ? 'gaveUp' : 'running');
                next.set(row.key, outcome);
                if (previous.get(row.key) === outcome) continue;

                const name = row.album || row.artist;
                if (!name) continue;
                // B-026: a stalled gap placement and an album fill lb-bot reports
                // `needs_match` both settle as `outcome === 'failed'` (see
                // `outcomeFor` / `applyGapSummary` in `use-lbbot.ts`) but the files
                // are already sitting in lb-bot, waiting to be filed — not lost.
                // `announcementKindFor` is the one place that tells the two apart.
                const stalledPlacement =
                    'stalledPlacement' in row ? row.stalledPlacement === true : false;
                const settled: AnnounceRow = {
                    albumId: 'albumId' in row ? row.albumId : undefined,
                    groupId: row.groupId,
                    isGap: row.isGap,
                    outcome,
                    rgid: 'rgid' in row ? row.rgid : undefined,
                    stalledPlacement,
                    state: row.state,
                };
                const kind = announcementKindFor(settled);
                if (!kind) continue;
                if (kind === 'needsPick' && onAlbumPage(settled.albumId)) continue;
                const action = openerFor(
                    announcementTargetFor(settled),
                    row,
                    serverPageRef.current,
                );

                if (kind === 'done') {
                    const message = i18n.t('naviConnect.messages.done', { name });
                    toast.success({ action, message });
                    void lbBot?.notify('Download finished', message);
                } else if (kind === 'needsPick') {
                    const message = i18n.t('naviConnect.messages.needsPick', { name });
                    toast.info({ action, message });
                    void lbBot?.notify('Pick a source', message);
                } else if (kind === 'needsSorting') {
                    // The files downloaded but need a human in lb-bot's own workspace
                    // (a rename/move it can't do on its own) — this is not a failure,
                    // and must not read like one or send the user hunting for a retry
                    // that would only refetch what's already on disk.
                    //
                    // The desktop notification stays text-only: it takes {title, body}
                    // (`lbbot-notify` in `src/main/features/core/lbbot/index.ts`) and its
                    // click handler just refocuses the window.
                    const message = i18n.t('naviConnect.messages.needsSorting', { name });
                    toast.info({ action, message });
                    void lbBot?.notify('Needs sorting out', message);
                } else {
                    const message = i18n.t('naviConnect.messages.couldntGet', { name });
                    toast.error({
                        action,
                        // lb-bot's own sentence names the cause — "103 peers offered
                        // 2,047 files, but none in FLAC…" — and is far more use than
                        // any wording of ours.
                        message: row.reason
                            ? i18n.t('naviConnect.messages.couldntGetWhy', {
                                  name,
                                  reason: row.reason,
                              })
                            : message,
                    });
                    void lbBot?.notify("Download didn't work", message);
                }
            }

            seen.current = next;
        });
    }, []);
};
