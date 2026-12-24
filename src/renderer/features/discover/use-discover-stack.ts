import { useEffect, useMemo, useState } from 'react';

import { useDiscoverGenre } from './discover-genre.store';
import { discoverStack, type StackEntry } from './model/discover-stack';
import { useDiscoverSeedArtist } from './use-discover-seed';

import {
    useLbBotAvailable,
    useLbBotDeezerChart,
    useLbBotDeezerEditorial,
    useLbBotDeezerGenres,
    useLbBotFollows,
    useLbBotFreshReleases,
    useLbBotRelatedArtists,
    useLbBotSimilarArtists,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';
import {
    useFreshDays,
    useFreshScope,
    useFreshSort,
    useFreshType,
} from '/@/renderer/features/lbbot/stores/fresh-filters.store';
import { followedMbids, followsReadPending } from '/@/renderer/features/lbbot/utils/follows';
import { freshScopeInEffect, freshShelf } from '/@/renderer/features/lbbot/utils/fresh-order';

/** How long the stack waits for its slowest source before it shows what the others brought. */
const STACK_SETTLE_MS = 4000;

/**
 * The four sources of the Discover stack, read through the hooks the rows already use (so a visit to
 * a row and to the stack fetch nothing twice), dealt by the pure `discoverStack`. `loading` is true
 * while a source is still on its way (for at most `STACK_SETTLE_MS` once there are cards to show), so
 * the page shows skeletons rather than "nothing to suggest", or a stack that is about to be re-dealt.
 * `answered` is false when no source gave an answer at all: nothing is known then, not that there is
 * nothing.
 */
export const useDiscoverStack = (
    limit = 20,
): {
    answered: boolean;
    entries: StackEntry[];
    loading: boolean;
    refetch: () => Promise<unknown>;
} => {
    const available = useLbBotAvailable();

    const days = useFreshDays();
    const storedScope = useFreshScope();
    const sort = useFreshSort();
    const type = useFreshType();
    const freshQuery = useLbBotFreshReleases(days);
    const follows = useLbBotFollows();
    const followed = useMemo(() => followedMbids(follows.data), [follows.data]);
    const followsPending = followsReadPending(follows);
    const freshData = freshQuery.isPlaceholderData && !available ? undefined : freshQuery.data;
    const scope = freshScopeInEffect(freshData?.releases, storedScope, followed, followsPending);
    const fresh = useMemo(
        () =>
            freshShelf(
                freshData?.releases,
                { followed, followsPending, scope, sort, type },
                // The page's clock rule: read when the rows or the filters change.
                // eslint-disable-next-line react-hooks/purity
                Date.now(),
            ),
        [freshData, followed, followsPending, scope, sort, type],
    );

    const { pending: seedPending, seed } = useDiscoverSeedArtist();
    const similarQuery = useLbBotSimilarArtists({
        images: true,
        mbid: seed?.mbid,
        name: seed?.name,
    });
    const related = useLbBotRelatedArtists({ mbid: seed?.mbid, name: seed?.name });
    const similar = useMemo(
        () => [...(similarQuery.data?.artists ?? []), ...(related.data?.artists ?? [])],
        [similarQuery.data, related.data],
    );

    const genre = useDiscoverGenre();
    const genres = useLbBotDeezerGenres().data?.genres ?? [];
    const chartGenreName = genre === '0' ? '' : (genres.find((g) => g.id === genre)?.name ?? '');
    const chartQuery = useLbBotDeezerChart(20, genre);
    const picksQuery = useLbBotDeezerEditorial(20, genre);

    const entries = useMemo(
        () =>
            discoverStack(
                {
                    chart: chartQuery.data?.albums ?? [],
                    chartGenreName,
                    fresh,
                    picks: picksQuery.data?.albums ?? [],
                    similar,
                    similarSeed: similarQuery.data?.because ?? seed?.name ?? '',
                },
                limit,
            ),
        [
            chartQuery.data,
            chartGenreName,
            fresh,
            picksQuery.data,
            similar,
            similarQuery.data,
            seed,
            limit,
        ],
    );

    const anyLoading =
        freshQuery.isLoading ||
        seedPending ||
        similarQuery.isLoading ||
        related.isLoading ||
        chartQuery.isLoading ||
        picksQuery.isLoading;
    // The sources answer at different times and are dealt into one order, so cards drawn after the
    // first answer were reshuffled (and the stack grew, moving the page under it) at every later one.
    // The skeleton stands until all of them are in, or for STACK_SETTLE_MS when one is slow.
    const [waitedOut, setWaitedOut] = useState(false);
    useEffect(() => {
        const timer = window.setTimeout(() => setWaitedOut(true), STACK_SETTLE_MS);
        return () => window.clearTimeout(timer);
    }, []);
    const loading = anyLoading && (entries.length === 0 || !waitedOut);

    const answered = [freshQuery, similarQuery, related, chartQuery, picksQuery].some(
        (q) => !!q.data,
    );
    const refetch = () =>
        Promise.all([freshQuery.refetch(), chartQuery.refetch(), picksQuery.refetch()]);

    return { answered, entries, loading, refetch };
};
