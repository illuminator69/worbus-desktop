import type { CSSProperties } from 'react';

import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { generatePath, useNavigate } from 'react-router';

import styles from './genre-tiles.module.css';

import { PreviewGrid } from '/@/renderer/features/discover/components/preview-grid';
import { genresQueries } from '/@/renderer/features/genres/api/genres-api';
import arrival from '/@/renderer/features/motion/arrival.module.css';
import { AppRoute } from '/@/renderer/router/routes';
import { useCurrentServerId } from '/@/renderer/store';
import { tintHues } from '/@/shared/components/animations/tint-hues';
import { GenreListSort, SortOrder } from '/@/shared/types/domain-types';

/**
 * The library's genres as coloured tiles, "Name / N albums", the biggest first. The hub shows one row
 * of whole tiles (at most `limit`); `/browse/genres` shows them all. A tile opens the genre's page.
 */
export const GenreTiles = ({ limit }: { limit?: number }) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const serverId = useCurrentServerId();
    const { data, isLoading } = useQuery(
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
    // Tiles that were not there when the row mounted arrive; tiles the cache already held do not.
    const [bornEmpty] = useState(all.length === 0);
    if (all.length === 0) {
        // The hub's row keeps its height while the library answers.
        if (!isLoading || limit === undefined) return null;
        return (
            <PreviewGrid max={limit}>
                {Array.from({ length: limit }, (_, index) => (
                    <div
                        aria-hidden
                        className={clsx(styles.tile, styles.placeholder)}
                        key={index}
                    />
                ))}
            </PreviewGrid>
        );
    }
    const shown = limit === undefined ? all : all.slice(0, limit);

    const tiles = shown.map((genre, index) => {
        const [a, b] = tintHues(genre.name);
        return (
            <button
                className={clsx(styles.tile, bornEmpty && arrival.arrive)}
                key={genre.id}
                onClick={() =>
                    navigate(generatePath(AppRoute.LIBRARY_GENRES_DETAIL, { genreId: genre.id }))
                }
                style={
                    {
                        '--arrive-delay': `${Math.min(index, 12) * 30}ms`,
                        '--tile-a': `hsl(${a} 55% 38%)`,
                        '--tile-b': `hsl(${b} 55% 26%)`,
                    } as CSSProperties
                }
                type="button"
            >
                <span className={styles.name}>{genre.name}</span>
                <span className={styles.count}>
                    {t('naviConnect.browse.genreAlbums', { count: genre.albumCount ?? 0 })}
                </span>
            </button>
        );
    });

    return limit === undefined ? (
        <div className={styles.grid}>{tiles}</div>
    ) : (
        <PreviewGrid max={limit}>{tiles}</PreviewGrid>
    );
};
