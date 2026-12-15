import type { ReactNode } from 'react';

import { Link } from 'react-router';

import styles from './row-header.module.css';

import { TextTitle } from '/@/shared/components/text-title/text-title';
import { Text } from '/@/shared/components/text/text';

/**
 * The one header every Browse section wears: the display title, an optional one-line subtitle, and
 * "See all" at the right edge. A carousel row draws it in GridCarousel's title slot; a preview, the
 * Discover stack and the Genres section draw it over their own grids.
 */
export const RowHeader = ({
    aside,
    seeAll,
    subtitle,
    title,
}: {
    /** A control that scopes the row, under the subtitle (the Deezer genre chips). */
    aside?: ReactNode;
    seeAll?: { label: string; to: string };
    subtitle?: string;
    title: string;
}) => (
    <div className={styles.header}>
        <div className={styles.titleRow}>
            <TextTitle fw={700} isNoSelect order={3}>
                {title}
            </TextTitle>
            {seeAll && (
                <Text className={styles.seeAll} isMuted size="sm">
                    <Link to={seeAll.to}>{seeAll.label}</Link>
                </Text>
            )}
        </div>
        {subtitle && (
            <Text isMuted size="sm">
                {subtitle}
            </Text>
        )}
        {aside}
    </div>
);
