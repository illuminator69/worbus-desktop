import { Suspense, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import styles from '../components/listening.module.css';

import { RoleGatedRoute } from '/@/renderer/features/hub/components/role-gated-route';
import {
    isListeningUnavailable,
    LbBotReadError,
    useLbBotAvailable,
    useListeningRecent,
    useListeningStatus,
    useListeningSummary,
    useListeningSupported,
    useListeningUnowned,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { useServerAway } from '/@/renderer/features/lbbot/hooks/use-server-away';
import { useListeningSync } from '/@/renderer/features/lbbot/hooks/use-sync-watch';
import {
    DailyChart,
    FirstHeard,
    Genres,
    Heatmap,
    HoursChart,
    MonthChart,
    RecentSection,
    StatTiles,
    TopLists,
    UnownedSection,
    YearHeatmap,
} from '/@/renderer/features/listening/components/listening-sections';
import {
    emptyPeriodText,
    fetchableYear,
    LISTENING_TABS,
    ListeningTab,
    partialYearNote,
    periodOptions,
    periodOrDefault,
    readListeningChoice,
    readState,
    showsPeriodPicker,
    statusLines,
    statusView,
    writeListeningChoice,
} from '/@/renderer/features/listening/listening-logic';
import { ForkListPage } from '/@/renderer/features/shared/components/fork-list-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { SegmentedControl } from '/@/shared/components/segmented-control/segmented-control';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Stack } from '/@/shared/components/stack/stack';
import { Text } from '/@/shared/components/text/text';
import { LbBotListeningPeriod } from '/@/shared/types/lbbot-types';

/**
 * navi-connect: My Listening — aggregates over the user's ListenBrainz history,
 * mirrored by lb-bot. Everything shown is a field of lb-bot's answer.
 *
 * By `status.state`: `off` → an explanation and nothing else; `importing` →
 * "Importing N of M" above whatever the summary already holds; `error` → the
 * stored numbers plus lb-bot's error text; `ready` → the numbers. Offline, the
 * persisted body for the period is shown with a note. A route that is not there
 * (lb-bot older than the hub, 404) shows one quiet sentence, never an error.
 */
const errorOf = (error: Error | null): null | { message: string; status: number } =>
    error
        ? { message: error.message, status: error instanceof LbBotReadError ? error.status : 0 }
        : null;

/** A stored epoch-seconds timestamp as the status line shows it. */
const when = (epochSeconds: null | number): string =>
    epochSeconds ? new Date(epochSeconds * 1000).toLocaleString() : 'never';

/** The one period control: drawn on the tabs whose content it changes (L2). Its choices are the
 *  rolling periods and the calendar years lb-bot holds; up to eight, so it scrolls inside its own
 *  box rather than clip a label or widen the page. */
const PeriodPicker = ({
    onChange,
    options,
    value,
}: {
    onChange: (period: LbBotListeningPeriod) => void;
    options: { label: string; value: LbBotListeningPeriod }[];
    value: LbBotListeningPeriod;
}) => (
    <div className={styles.periodScroll}>
        <SegmentedControl
            data={options}
            onChange={(next) => onChange(next as LbBotListeningPeriod)}
            value={value}
        />
    </div>
);

const ListeningRoute = () => {
    const { t } = useTranslation();
    // B-465: the tab and the period are in the URL, so a remount (the layout swaps at the narrow
    // breakpoint) reads them back. Replaced, not pushed: a tab press is not a page.
    const [searchParams, setSearchParams] = useSearchParams();
    const { period: chosen, tab } = readListeningChoice(searchParams);
    const setPeriod = useCallback(
        (period: LbBotListeningPeriod) =>
            setSearchParams((current) => writeListeningChoice(current, { period }), {
                replace: true,
            }),
        [setSearchParams],
    );
    const setTab = useCallback(
        (next: ListeningTab) =>
            setSearchParams((current) => writeListeningChoice(current, { tab: next }), {
                replace: true,
            }),
        [setSearchParams],
    );
    const [unownedKind, setUnownedKind] = useState<'album' | 'artist'>('album');

    const available = useLbBotAvailable();
    const away = useServerAway();
    const supported = useListeningSupported();
    const statusQuery = useListeningStatus();
    // A body persisted before years carries none: no year choices, never an error. The running year
    // is the app's clock; the choices are UTC, so the newest may still be empty here.
    const years = statusQuery.data?.years;
    const options = useMemo(() => periodOptions(years ?? []), [years]);
    const thisYear = new Date().getFullYear();
    // A period held in state that the status no longer offers is the default (read the status
    // first: with none read yet the choice stands).
    const period = statusQuery.data ? periodOrDefault(chosen, options) : chosen;
    const view = statusQuery.data ? statusView(statusQuery.data) : null;
    const off = view?.kind === 'off';
    const older = [statusQuery.error].some(isListeningUnavailable);
    // Nothing to read when the mirror is off, or an answer said this lb-bot is older.
    const readable = !off && !older;
    // The choices are UTC years, the window is this zone's: a year ahead of this zone's is not
    // asked for (lb-bot would answer 400). It reads as empty, and its choice stays in the picker.
    const futureYear = !fetchableYear(period, thisYear);
    const summaryQuery = useListeningSummary(period, view?.poll === true, readable && !futureYear);
    // Only the tab that shows a list reads it.
    const unownedQuery = useListeningUnowned(
        period,
        unownedKind,
        readable && !futureYear && tab === 'not-in-library',
    );
    const recentQuery = useListeningRecent(readable && tab === 'history');

    // `keepPreviousData` holds the PREVIOUS period's body while the new one loads:
    // it is not this period's answer, so it is dimmed while fetching and dropped
    // when nothing can fetch (lb-bot unreachable would leave it standing for good).
    const placeholder = summaryQuery.isPlaceholderData;
    // A year not asked for has no body, and a held one (`keepPreviousData`) is not its answer.
    const summary = futureYear || (placeholder && !supported) ? undefined : summaryQuery.data;
    const recentRows = useMemo(
        () => recentQuery.data?.pages.flatMap((page) => page.rows) ?? [],
        [recentQuery.data],
    );
    const unavailable = [statusQuery.error, summaryQuery.error].some(isListeningUnavailable);
    const loading = supported && !summary && !off && !futureYear && summaryQuery.isPending;
    const listeningSync = useListeningSync();
    // A status that could not be read is no status (a failed re-read leaves the last
    // data in place); the line says what the read is doing instead.
    const status = statusQuery.isError ? null : (statusQuery.data ?? null);
    const statusBlock = status ? statusLines(status, when) : null;
    // Asked for only where lb-bot can do it: the routes exist, this lb-bot is not
    // older, and a ListenBrainz user is configured (`off` has nothing to pull).
    const canSync = supported && !older && !off;
    const summaryTab = tab === 'overview' || tab === 'activity';
    // Drawn whenever the page has something to pick for: a body, an empty year not asked for, or a
    // failed read (a failed pick must never strand the user without the control).
    const picker =
        summaryTab &&
        showsPeriodPicker(tab) &&
        !off &&
        !unavailable &&
        (!!summary || futureYear || summaryQuery.isError);
    // The body is drawn by what it IS, not by what is picked: while the new period loads, the
    // previous body stays dimmed in its own layout and nothing collapses in between.
    const bodyYear = summary && typeof summary.year === 'number' ? summary.year : null;
    const bodyPeriod = (summary?.period || period) as LbBotListeningPeriod;
    const partialNote =
        bodyYear !== null && summary?.partial === true ? partialYearNote(bodyYear) : '';
    // A partial year is not called empty: it is called incomplete.
    const emptyNote =
        summary && summary.totals.plays === 0 && view?.kind !== 'importing' && !partialNote
            ? emptyPeriodText(bodyPeriod, thisYear)
            : '';

    return (
        <ForkListPage
            actions={
                canSync && (
                    <Button
                        disabled={!available || listeningSync.watching || listeningSync.starting}
                        loading={listeningSync.watching || listeningSync.starting}
                        onClick={() => void listeningSync.sync()}
                        variant="default"
                    >
                        Sync now
                    </Button>
                )
            }
            filters={
                supported &&
                !off &&
                !unavailable && (
                    <Group gap="xs">
                        {LISTENING_TABS.map((item) => (
                            <Button
                                key={item.id}
                                onClick={() => setTab(item.id)}
                                variant={tab === item.id ? 'filled' : 'subtle'}
                            >
                                {item.label}
                            </Button>
                        ))}
                    </Group>
                )
            }
            title={t('page.sidebar.statistics')}
        >
            <Stack gap="xl">
                {/* The status, ONCE (L8): a banner when there is something to say
                (importing, error, off), a plain line only when ready. */}
                {supported && !older && (
                    <Stack gap={2}>
                        {statusBlock?.banner && (
                            <div className={styles.banner}>
                                <Text weight={600}>{statusBlock.banner.headline}</Text>
                                <Text isMuted size="sm">
                                    {statusBlock.banner.detail}
                                </Text>
                            </div>
                        )}
                        {statusBlock?.line && (
                            <Text isMuted size="sm">
                                {statusBlock.line}
                            </Text>
                        )}
                        {statusBlock?.meta && (
                            <Text isMuted size="xs">
                                {statusBlock.meta}
                            </Text>
                        )}
                        {!statusBlock && (
                            <Text isMuted size="sm">
                                {!available && away
                                    ? `${away}.`
                                    : statusQuery.isError
                                      ? 'Could not read the listening status.'
                                      : 'Loading…'}
                            </Text>
                        )}
                        {listeningSync.text && <Text size="sm">{listeningSync.text}</Text>}
                        {listeningSync.error && (
                            <Text
                                c={listeningSync.error.older ? undefined : 'red'}
                                isMuted={listeningSync.error.older}
                                size="sm"
                            >
                                {`Listening: ${listeningSync.error.message}`}
                            </Text>
                        )}
                    </Stack>
                )}

                {unavailable || (!supported && !summary && available) ? (
                    <Text isMuted>
                        Your Worbus Server needs an update to show listening history.
                    </Text>
                ) : null}

                {!supported && !available && away && !summary && (
                    <Text isMuted>{away}, so there is no listening history to read.</Text>
                )}

                {!available && away && summary && (
                    <Text isMuted size="sm">
                        {away}. Showing the last numbers it gave.
                    </Text>
                )}

                {((summaryTab && loading) || (!available && away === null && !summary)) && (
                    <Spinner container />
                )}

                {/* A failure is not "nothing here": no body, not a 404 (that has
                    its own sentence), and the read errored. The words are the page's own, never
                    lb-bot's error text; the picker stays above so another period can be tried. */}
                {summaryTab &&
                    supported &&
                    !summary &&
                    !unavailable &&
                    !off &&
                    !futureYear &&
                    summaryQuery.isError &&
                    (() => {
                        const refused =
                            summaryQuery.error instanceof LbBotReadError &&
                            summaryQuery.error.status === 400;
                        return (
                            <Group gap="sm">
                                <Text isMuted>
                                    {refused
                                        ? "Your Worbus Server couldn't answer this period. Pick another."
                                        : 'Could not load listening history for this period.'}
                                </Text>
                                {!refused && (
                                    <Button
                                        onClick={() => void summaryQuery.refetch()}
                                        size="compact-sm"
                                        variant="default"
                                    >
                                        Retry
                                    </Button>
                                )}
                            </Group>
                        );
                    })()}

                {picker && <PeriodPicker onChange={setPeriod} options={options} value={period} />}

                {summaryTab && futureYear && !off && !unavailable && (
                    <Text isMuted>{emptyPeriodText(period, thisYear)}</Text>
                )}

                {tab === 'overview' && summary && !off && (
                    <div className={styles.stack} style={{ opacity: placeholder ? 0.5 : 1 }}>
                        {partialNote && (
                            <Text isMuted size="sm">
                                {partialNote}
                            </Text>
                        )}
                        {emptyNote && <Text isMuted>{emptyNote}</Text>}
                        <StatTiles summary={summary} />
                        <TopLists period={bodyPeriod} summary={summary} />
                        {bodyYear !== null && <FirstHeard summary={summary} />}
                        <Genres summary={summary} />
                    </div>
                )}

                {tab === 'activity' && summary && !off && (
                    <div className={styles.stack} style={{ opacity: placeholder ? 0.5 : 1 }}>
                        {partialNote && (
                            <Text isMuted size="sm">
                                {partialNote}
                            </Text>
                        )}
                        {emptyNote && <Text isMuted>{emptyNote}</Text>}
                        {bodyYear === null ? (
                            <>
                                <Heatmap summary={summary} />
                                <DailyChart period={bodyPeriod} summary={summary} />
                            </>
                        ) : (
                            <>
                                <YearHeatmap summary={summary} />
                                <MonthChart summary={summary} />
                            </>
                        )}
                        <HoursChart summary={summary} />
                    </div>
                )}

                {tab === 'history' && supported && !off && !unavailable && (
                    <RecentSection
                        hasMore={recentQuery.hasNextPage}
                        loadingMore={recentQuery.isFetchingNextPage}
                        onMore={() => void recentQuery.fetchNextPage()}
                        onRetry={() => void recentQuery.refetch()}
                        read={readState({
                            available,
                            error: errorOf(recentQuery.error),
                            fetching: recentQuery.isFetching,
                            hasData: recentQuery.data !== undefined,
                            rowCount: recentRows.length,
                            supported,
                        })}
                        rows={recentRows}
                    />
                )}

                {tab === 'not-in-library' && supported && !off && !unavailable && (
                    <>
                        <PeriodPicker onChange={setPeriod} options={options} value={period} />
                        {futureYear ? (
                            <Text isMuted>{emptyPeriodText(period, thisYear)}</Text>
                        ) : (
                            <UnownedSection
                                kind={unownedKind}
                                onKind={setUnownedKind}
                                onRetry={() => void unownedQuery.refetch()}
                                period={period}
                                read={readState({
                                    available,
                                    error: errorOf(unownedQuery.error),
                                    fetching: unownedQuery.isFetching,
                                    hasData: unownedQuery.data !== undefined,
                                    rowCount: unownedQuery.data?.rows.length ?? 0,
                                    supported,
                                })}
                                rows={unownedQuery.data?.rows}
                            />
                        )}
                    </>
                )}
            </Stack>
        </ForkListPage>
    );
};

const ListeningRouteWithBoundary = () => {
    const { t } = useTranslation();
    return (
        <PageErrorBoundary>
            <Suspense fallback={<Spinner container />}>
                {/* Worbus P2 (R28): the primary user's only - never another account's cached plays. */}
                <RoleGatedRoute gate="listening" title={t('page.sidebar.statistics')}>
                    <ListeningRoute />
                </RoleGatedRoute>
            </Suspense>
        </PageErrorBoundary>
    );
};

export default ListeningRouteWithBoundary;
