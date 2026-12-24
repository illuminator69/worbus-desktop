import clsx from 'clsx';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';

import styles from '../routes/lbbot-downloads-route.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import { ReleasePill } from '/@/renderer/features/discography/components/release-pill';
import { confirmRemoveAsk } from '/@/renderer/features/lbbot/components/remove-ask-confirm';
import {
    askLine,
    declineStands,
    othersAsking,
    placeRows,
    rememberRows,
    rowActions,
    rowNotice,
    sectionRows,
    showAskedHeading,
    wishlistEmptyLine,
    WishlistGone,
    WishlistPlacement,
    WishlistRowAction,
    wishlistRowLabel,
    wishlistRowLines,
    wishlistSections,
} from '/@/renderer/features/lbbot/components/wishlist-copy';
import {
    caaCoverUrl,
    useHubSupports,
    useLbBotAvailable,
    useLbBotDownloadsShown,
    useLbBotWishlist,
    useWishlistActions,
    useWishlistWho,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { useServerAway } from '/@/renderer/features/lbbot/hooks/use-server-away';
import {
    readDeclinedOpen,
    writeDeclinedOpen,
} from '/@/renderer/features/lbbot/utils/activity-filters';
import { externalAlbumPathFor } from '/@/renderer/features/lbbot/utils/external-paths';
import { followWishlistLine } from '/@/renderer/features/lbbot/utils/follows';
import { Fold } from '/@/renderer/features/motion/fold';
import { HoldWhile } from '/@/renderer/features/motion/hold-while';
import { TuckedFold, useDrawnWhileFolding } from '/@/renderer/features/page-box/page-box';
import { escapePressed } from '/@/renderer/features/page-box/page-boxes';
import { useHubStore } from '/@/renderer/store/hub.store';
import { formatDateRelative } from '/@/renderer/utils/format';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Skeleton } from '/@/shared/components/skeleton/skeleton';
import { Stack } from '/@/shared/components/stack/stack';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';
import { LibraryItem } from '/@/shared/types/domain-types';
import { LbBotWishlist, LbBotWishlistEntry } from '/@/shared/types/lbbot-types';

/**
 * navi-connect: the wishlist - albums nobody was sharing when you asked.
 *
 * It exists because of one specific dead end. lb-bot reports `no_source`
 * only after walking its **entire** ranked source list, and it deliberately
 * never auto-retries that failure: re-running the identical search against the
 * identical peers under the identical format policy produces the identical
 * failure, so an automatic retry would be a busy loop that looks like progress.
 * `retryable: false` is the honest verdict on that request.
 *
 * What it is *not* a verdict on is the album. The Soulseek swarm changes over
 * hours - someone comes online, someone shares a folder - so the same search
 * tomorrow is a genuinely different search. The wishlist is where that slow
 * re-search lives, and it is the one place in this client where
 * `retryable: false` turns into an action rather than a shrug.
 *
 * Which is also why there is no "retry now" button here: pressing it would run
 * exactly the search that already failed. The waiting is the mechanism.
 *
 * It is a page of its own in the sidebar (Worbus P1, F3), and still a section of
 * the Downloads page (a chip beside the ledger's) while downloading is on.
 *
 * Worbus P1: while downloading is off lb-bot does not search, so a row says the
 * album is kept for later, with no attempts and no reason (`wishlist-copy.ts`).
 *
 * Non-admin asks (2026-11-15): an admin sees an "Asked for" section first (who asked and when,
 * Approve, Decline with an optional note typed in the row, Find sources where the server downloads),
 * then the list, then the declined rows folded; a non-admin sees their own rows first and can withdraw only those.
 * Where each row stands is fixed when the page loads: an acted-on row keeps its place with its new
 * state, and a row this page took off the list stays as a line saying so, until the next visit.
 */
export const WishlistList = () => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const downloadsShown = useLbBotDownloadsShown();
    const who = useWishlistWho();
    // Ruling 16: the follow line names whose follow added a row, by the signed-in user's name.
    const account = useHubStore((state) => state.user?.name ?? '');
    const canDecide = useHubSupports('POST /lb/wishlist/decide');
    const available = useLbBotAvailable();
    const away = useServerAway();
    const offered = useHubSupports('GET /lb/wishlist');
    const { data, isLoading } = useLbBotWishlist();
    const { decide, remove } = useWishlistActions();
    const [busy, setBusy] = useState('');
    // The row being declined and the note so far: kept here, so a poll does not clear it.
    const [declining, setDeclining] = useState<null | { note: string; rgid: string }>(null);
    const sending = useRef(new Set<string>());
    const root = useRef<HTMLDivElement>(null);
    const [gone, setGone] = useState<Record<string, WishlistGone>>({});
    // B-465: in the URL, so a remount at the narrow breakpoint keeps the fold as it was.
    const [searchParams, setSearchParams] = useSearchParams();
    const showDeclined = readDeclinedOpen(searchParams);
    const setShowDeclined = (update: (open: boolean) => boolean) =>
        setSearchParams(
            (current) => writeDeclinedOpen(current, update(readDeclinedOpen(current))),
            {
                replace: true,
            },
        );
    // Placed once per read (adjusting state while rendering): a new read places only new rows.
    const [placed, setPlaced] = useState<null | WishlistPlacement>(null);
    const [placedFor, setPlacedFor] = useState<LbBotWishlist | undefined>(undefined);
    // Every row read this visit, for one that then leaves elsewhere (Ruling 18).
    const [seen, setSeen] = useState<Record<string, LbBotWishlistEntry>>({});
    const entries = data?.entries ?? [];
    const sections = wishlistSections(entries, who.admin);
    const placement = data && placedFor !== data ? placeRows(placed, sections) : placed;
    if (data && placedFor !== data) {
        setPlacedFor(data);
        setPlaced(placement);
        setSeen(rememberRows(seen, entries));
    }
    // The answer dropped (another account signed in on this device, `clearLbQueries`): nothing of
    // the last one's rows, placed or taken off, is kept for the next.
    if (!data && placedFor) {
        setPlacedFor(undefined);
        setPlaced(null);
        setGone({});
        setSeen({});
    }
    const actionsOf = (entry: LbBotWishlistEntry) =>
        rowActions(entry, who.admin, downloadsShown, canDecide);
    if (declining && data && !declineStands(declining.rgid, entries, actionsOf)) {
        setDeclining(null);
    }
    // lb-bot's own cadence, rather than a number written here. The whole
    // mechanism is waiting, so "how long" is the first question this list has to
    // answer - and hard-coding it would be a sentence that quietly goes wrong
    // the day the sweep interval changes.
    const everyHours = data?.intervalSeconds
        ? Math.max(1, Math.round(data.intervalSeconds / 3600))
        : 0;

    if (isLoading || (!data && !available && away === null)) {
        return (
            <Stack gap="sm">
                <Skeleton height={74} />
                <Skeleton height={74} />
                <Skeleton height={74} />
            </Stack>
        );
    }

    // No answer is not an empty wishlist: say which it is.
    if (!data) {
        return (
            <Text isMuted>
                {available
                    ? t(`naviConnect.wishlist.${offered ? 'readFailed' : 'older'}`)
                    : t('naviConnect.wishlist.away', { away })}
            </Text>
        );
    }

    const byId = new Map(entries.map((entry) => [entry.rgid, entry]));
    const asked = sectionRows(placement?.asked ?? [], byId, gone, seen);
    const list = sectionRows(placement?.list ?? [], byId, gone, seen);
    const declined = sectionRows(placement?.declined ?? [], byId, gone, seen);

    if (!asked.length && !list.length && !declined.length) {
        // The server's mode, whoever reads it, as the rows' lines (note 9).
        const empty = wishlistEmptyLine(who.modeShown, everyHours);
        return <Text isMuted>{t(empty.key, empty.values)}</Text>;
    }

    const name = (entry: LbBotWishlistEntry) => entry.title || entry.rgid;

    const run = async (entry: LbBotWishlistEntry, action: () => Promise<void>) => {
        setBusy(entry.rgid);
        await action();
        setBusy('');
    };

    const approve = (entry: LbBotWishlistEntry) =>
        run(entry, async () => {
            const answer = await decide({ decision: 'approve', rgid: entry.rgid });
            if (answer && !answer.changed) {
                toast.info({
                    message: t('naviConnect.asks.decidedAlready', { title: name(entry) }),
                });
            }
        });

    const rowOf = (rgid: string) =>
        root.current?.querySelector<HTMLElement>(`[data-wishlist-row="${rgid}"]`);

    const cancelDecline = (rgid: string) => {
        setDeclining(null);
        // Once its button is there again.
        window.setTimeout(
            () =>
                rowOf(rgid)
                    ?.querySelector<HTMLElement>('[data-wishlist-decline]')
                    ?.focus({ preventScroll: true }),
            0,
        );
    };

    const sendDecline = async (entry: LbBotWishlistEntry) => {
        // Two presses of Enter in one tick are one decision.
        if (sending.current.has(entry.rgid) || declining?.rgid !== entry.rgid) return;
        sending.current.add(entry.rgid);
        try {
            await run(entry, async () => {
                const answer = await decide({
                    decision: 'decline',
                    note: declining.note.trim(),
                    rgid: entry.rgid,
                });
                // Refused (its reason is a toast): the field stays, with the note in it.
                if (!answer) return;
                setDeclining((current) => (current?.rgid === entry.rgid ? null : current));
                // Unless the user has gone on, to another row's note for one.
                const row = rowOf(entry.rgid);
                const { activeElement } = document;
                if (activeElement === document.body || row?.contains(activeElement)) {
                    row?.focus({ preventScroll: true });
                }
                if (!answer.changed) {
                    toast.info({
                        message: t('naviConnect.asks.decidedAlready', { title: name(entry) }),
                    });
                }
            });
        } finally {
            sending.current.delete(entry.rgid);
        }
    };

    const takeOff = (entry: LbBotWishlistEntry, how: WishlistGone['how']) =>
        run(entry, async () => {
            if (await remove(entry.rgid)) {
                setGone((marks) => ({ ...marks, [entry.rgid]: { how, title: name(entry) } }));
            }
        });

    const open = (entry: LbBotWishlistEntry) =>
        navigate(
            externalAlbumPathFor({ artist: entry.artist, rgid: entry.rgid, title: entry.title }),
        );

    const buttons: Record<
        WishlistRowAction,
        (entry: LbBotWishlistEntry, off: boolean) => ReactNode
    > = {
        approve: (entry, off) => (
            <Button
                disabled={off}
                key="approve"
                onClick={() => void approve(entry)}
                variant="default"
            >
                {t('naviConnect.asks.approve')}
            </Button>
        ),
        decline: (entry, off) => (
            // Unseen while its field is open: that one has the Decline to press.
            <Button
                data-wishlist-decline=""
                disabled={off}
                key="decline"
                onClick={() => setDeclining({ note: '', rgid: entry.rgid })}
                style={declining?.rgid === entry.rgid ? { visibility: 'hidden' } : undefined}
                variant="subtle"
            >
                {t('naviConnect.asks.decline')}
            </Button>
        ),
        // The album page, where Find sources and its picker are.
        find: (entry, off) => (
            <Button disabled={off} key="find" onClick={() => open(entry)} variant="subtle">
                {t('naviConnect.asks.findSources')}
            </Button>
        ),
        remove: (entry, off) => (
            <Button
                disabled={off}
                key="remove"
                onClick={() => {
                    // B-507: an admin's removal takes other people's asks along: ask first.
                    const others = othersAsking(entry.askers, account);
                    if (others === 0) {
                        void takeOff(entry, 'removed');
                        return;
                    }
                    confirmRemoveAsk({
                        count: others,
                        onConfirm: () => void takeOff(entry, 'removed'),
                        removeLabel: t('naviConnect.wishlist.remove'),
                        title: name(entry),
                    });
                }}
                variant="subtle"
            >
                {t('naviConnect.wishlist.remove')}
            </Button>
        ),
        withdraw: (entry, off) => (
            <Button
                disabled={off}
                key="withdraw"
                onClick={() => void takeOff(entry, 'withdrawn')}
                variant="subtle"
            >
                {t('naviConnect.asks.withdraw')}
            </Button>
        ),
    };

    const row = (shown: (typeof list)[number]) => {
        if (shown.kind === 'gone') {
            return (
                <div
                    aria-live="polite"
                    className={styles.row}
                    data-wishlist-gone=""
                    key={shown.rgid}
                >
                    <ItemImage
                        className={styles.image}
                        containerClassName={styles.cover}
                        itemType={LibraryItem.ALBUM}
                        src={caaCoverUrl(shown.rgid)}
                        type="table"
                    />
                    <Stack className={styles.body} gap="0.15rem">
                        <Text isMuted isNoSelect lineClamp={1}>
                            {shown.title}
                        </Text>
                        <Text isMuted size="sm">
                            {t(
                                shown.how === 'removed'
                                    ? 'naviConnect.asks.goneRemoved'
                                    : 'naviConnect.asks.goneWithdrawn',
                            )}
                        </Text>
                    </Stack>
                </div>
            );
        }
        const entry = shown.entry;
        // Gone elsewhere (another device): as last read, dimmed, nothing to do to it (Ruling 18).
        const stale = shown.kind === 'stale';
        // A wanted row's search lines follow the server's mode, whoever reads them.
        const lines = entry.state === 'wanted' ? wishlistRowLines(who.modeShown, entry) : null;
        const ask = askLine(entry, who.admin, who.modeShown);
        // Gaps and clips (D2): a "gaps" ask is the album's missing tracks, said where the state
        // words go, in every section (an admin's Asked for too).
        const label = wishlistRowLabel(entry);
        // Follow an artist (I-007): why a follow put the row there.
        const followLine = followWishlistLine(entry, account);
        const notice = rowNotice(shown, gone);
        const actions = stale ? [] : actionsOf(entry);
        const isDeclining = declining?.rgid === entry.rgid && actions.includes('decline');
        return (
            <div
                aria-disabled={stale || undefined}
                className={clsx(styles.row, styles.unfolds)}
                data-wishlist-row={entry.rgid}
                data-wishlist-state={stale ? 'stale' : entry.state}
                key={entry.rgid}
                style={stale ? { opacity: 0.5 } : undefined}
                // Where focus goes once its ask is declined (the button that had it is gone).
                tabIndex={-1}
            >
                <div className={styles.line}>
                    <ItemImage
                        className={styles.image}
                        containerClassName={styles.cover}
                        itemType={LibraryItem.ALBUM}
                        src={caaCoverUrl(entry.rgid)}
                        type="table"
                    />
                    <Stack className={styles.body} gap="0.15rem">
                        <Text isNoSelect lineClamp={1}>
                            {name(entry)}
                        </Text>
                        <Text isMuted size="sm">
                            {entry.artist}
                        </Text>
                        {notice && (
                            <Text aria-live="polite" data-wishlist-notice="" isMuted size="sm">
                                {t(notice)}
                            </Text>
                        )}
                        {label && (
                            <span data-wishlist-kind={entry.kind}>
                                <ReleasePill tone="partly">{t(label.key)}</ReleasePill>
                            </span>
                        )}
                        {ask && (
                            <Text isMuted size="sm">
                                {t(ask.key, {
                                    ...ask.values,
                                    ago: ask.at
                                        ? formatDateRelative(new Date(ask.at * 1000).toISOString())
                                        : '',
                                })}
                            </Text>
                        )}
                        {followLine && (
                            <Text data-follow-line="" isMuted size="sm">
                                {followLine}
                            </Text>
                        )}
                        {/* An admin's decline note, verbatim (a non-admin sees their own). */}
                        {entry.state === 'declined' && entry.note && (
                            <Text lineClamp={3} size="sm">
                                {entry.note}
                            </Text>
                        )}
                        {/* How often it has looked, which is the only evidence
                    the user has that waiting is doing anything. There is
                    deliberately no "found it" state: a landing DELETES
                    the row and fires /lb/notify, so an album that arrives
                    simply leaves this list. */}
                        {lines && (
                            <Text isMuted size="sm">
                                {t(lines.status.key, lines.status.values)}
                            </Text>
                        )}
                        {/* lb-bot's own sentence about the last attempt,
                    verbatim - the same rule the downloads ledger follows,
                    and for the same reason: it carries evidence no label
                    can. */}
                        {lines?.reason && (
                            <Text isMuted lineClamp={2} size="sm">
                                {lines.reason}
                            </Text>
                        )}
                    </Stack>
                    <Group gap="xs" wrap="nowrap">
                        {actions.map((action) => buttons[action](entry, busy === entry.rgid))}
                        {!stale && !actions.includes('find') && (
                            <Button onClick={() => open(entry)} variant="subtle">
                                {t('naviConnect.wishlist.open')}
                            </Button>
                        )}
                    </Group>
                </div>
                {who.admin && (
                    <div className={styles.under}>
                        <DeclineField
                            busy={busy === entry.rgid}
                            note={isDeclining ? declining.note : ''}
                            onCancel={() => cancelDecline(entry.rgid)}
                            onNote={(note) => setDeclining({ note, rgid: entry.rgid })}
                            onSend={() => void sendDecline(entry)}
                            open={isDeclining}
                        />
                    </div>
                )}
            </div>
        );
    };

    const askedHeading = showAskedHeading(asked.length, data?.asksNeedApproval);
    const waiting = asked.filter((r) => r.kind === 'row' && r.entry.state === 'asked').length;

    return (
        <Stack gap="lg" ref={root}>
            {asked.length > 0 && (
                <Stack data-wishlist-section="asked" gap="sm">
                    {askedHeading && (
                        <Text fw={600}>
                            {t('naviConnect.asks.askedFor')}
                            {waiting > 0 ? ` (${waiting})` : ''}
                        </Text>
                    )}
                    {asked.map(row)}
                </Stack>
            )}
            {list.length > 0 && (
                <Stack data-wishlist-section="list" gap="sm">
                    {askedHeading && <Text fw={600}>{t('naviConnect.asks.onTheList')}</Text>}
                    {list.map(row)}
                </Stack>
            )}
            {declined.length > 0 && (
                <Stack data-wishlist-section="declined" gap="sm">
                    <Group gap="xs">
                        <Text fw={600}>
                            {t('naviConnect.asks.declined')} ({declined.length})
                        </Text>
                        <Button
                            aria-expanded={showDeclined}
                            onClick={() => setShowDeclined((o) => !o)}
                            size="compact-sm"
                            variant="subtle"
                        >
                            {showDeclined ? t('naviConnect.asks.hide') : t('naviConnect.asks.show')}
                        </Button>
                    </Group>
                    <Fold name="wishlist-declined" open={showDeclined}>
                        <Stack gap="sm">{declined.map(row)}</Stack>
                    </Fold>
                </Stack>
            )}
        </Stack>
    );
};

/**
 * Decline, in the row it is about: an optional note for whoever asked (lb-bot keeps at most 500), with
 * the cursor in it. Enter declines, Escape cancels.
 */
const DeclineField = ({
    busy,
    note,
    onCancel,
    onNote,
    onSend,
    open,
}: {
    busy: boolean;
    note: string;
    onCancel: () => void;
    onNote: (note: string) => void;
    onSend: () => void;
    open: boolean;
}) => {
    const { t } = useTranslation();
    const drawn = useDrawnWhileFolding(open);
    const input = useRef<HTMLInputElement>(null);
    useEffect(() => {
        if (open) input.current?.focus({ preventScroll: true });
    }, [open]);
    return (
        <TuckedFold gap="0.15rem" name="wishlist-decline" open={open} revealed={open ? 'open' : ''}>
            {drawn && (
                <HoldWhile hold={!open}>
                    <Stack
                        gap="xs"
                        onKeyDown={(event) => {
                            if (!escapePressed(event)) return;
                            event.stopPropagation();
                            // Already sent: closing the field would look like it was stopped.
                            if (!busy) onCancel();
                        }}
                        pt="xs"
                    >
                        <TextInput
                            label={t('naviConnect.asks.noteLabel')}
                            maxLength={500}
                            onChange={(event) => onNote(event.currentTarget.value)}
                            onKeyDown={(event) => {
                                if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
                                event.preventDefault();
                                onSend();
                            }}
                            ref={input}
                            value={note}
                        />
                        <Group gap="xs">
                            <Button
                                disabled={busy}
                                loading={busy}
                                onClick={onSend}
                                size="compact-sm"
                                variant="filled"
                            >
                                {t('naviConnect.asks.decline')}
                            </Button>
                            <Button
                                disabled={busy}
                                onClick={onCancel}
                                size="compact-sm"
                                variant="subtle"
                            >
                                {t('common.cancel')}
                            </Button>
                        </Group>
                    </Stack>
                </HoldWhile>
            )}
        </TuckedFold>
    );
};
