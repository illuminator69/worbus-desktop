import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { generatePath, useNavigate } from 'react-router';

import { genresQueries } from '/@/renderer/features/genres/api/genres-api';
import { AppRoute } from '/@/renderer/router/routes';
import { useCurrentServerId } from '/@/renderer/store';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Text } from '/@/shared/components/text/text';
import { GenreListSort, SortOrder } from '/@/shared/types/domain-types';

/**
 * The library's genres as one line each, "Name / N albums", the biggest first. The hub shows the
 * first `limit` with "Show all N genres" under them, which opens the full Genres page.
 */
export const GenreTiles = ({ limit }: { limit?: number }) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const serverId = useCurrentServerId();
    const { data } = useQuery(
        genresQueries.list({
            query: {
                limit: -1,
                sortBy: GenreListSort.ALBUM_COUNT,
                sortOrder: SortOrder.DESC,
                startIndex: 0,
            },
            serverId,
        }),
    );
    const all = data?.items ?? [];
    if (all.length === 0) return null;
    const shown = limit === undefined ? all : all.slice(0, limit);

    return (
        <Group gap="xs" wrap="wrap">
            {shown.map((genre) => (
                <Button
                    key={genre.id}
                    onClick={() =>
                        navigate(
                            generatePath(AppRoute.LIBRARY_GENRES_DETAIL, { genreId: genre.id }),
                        )
                    }
                    size="compact-md"
                    variant="subtle"
                >
                    {genre.name}
                    <Text component="span" isMuted ml="xs" size="xs">
                        {t('naviConnect.browse.genreAlbums', { count: genre.albumCount ?? 0 })}
                    </Text>
                </Button>
            ))}
            {all.length > shown.length && (
                <Button
                    onClick={() => navigate(AppRoute.BROWSE_GENRES)}
                    size="compact-md"
                    variant="transparent"
                >
                    {t('naviConnect.browse.showAllGenres', { count: all.length })}
                </Button>
            )}
        </Group>
    );
};
