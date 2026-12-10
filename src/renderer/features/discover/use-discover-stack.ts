import { useMemo } from 'react';

import { useDiscoverGenre } from './discover-genre.store';
import { weeklyMissingAlbums } from './listenbrainz-rows';
import { discoverStack, type StackEntry } from './model/discover-stack';
import { useDiscoverSeedArtist } from './use-discover-seed';

import {
    useLbBotAvailable,
    useLbBotDeezerChart,
    useLbBotDeezerEditorial,
    useLbBotDeezerGenres,
    useLbBotFollows,
    useLbBotFreshReleases,
    useLbBotPlaylistsMissing,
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

/**
 * The five sources of the Discover stack, read through the hooks the rows already use (so a visit to
 * a row and to the stack fetch nothing twice), dealt by the pure `discoverStack`. `loading` is true
 * while any source with nothing yet is still on its way, so the page shows skeletons rather than
 * "nothing to suggest" before the first answer.
 */
export const useDiscoverStack = (limit = 20): { entries: StackEntry[]; loading: boolean } => {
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

    const weeklyQuery = useLbBotPlaylistsMissing();
    const weekly = useMemo(() => weeklyMissingAlbums(weeklyQuery.data), [weeklyQuery.data]);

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
                    weekly,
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
            weekly,
            limit,
        ],
    );

    const loading =
        entries.length === 0 &&
        (freshQuery.isLoading ||
            seedPending ||
            similarQuery.isLoading ||
            chartQuery.isLoading ||
            picksQuery.isLoading ||
            weeklyQuery.isLoading);

    return { entries, loading };
};
