import clsx from 'clsx';

import styles from './genre-chips.module.css';

import {
    useDiscoverGenre,
    useSetDiscoverGenre,
} from '/@/renderer/features/discover/discover-genre.store';
import { useLbBotDeezerGenres } from '/@/renderer/features/lbbot/hooks/use-lbbot';
import chipStyles from '/@/shared/components/chip/chip.module.css';

/** Deezer's genre chips, the one genre both Deezer pages and rows share. Nothing when the hub has none. */
export const GenreChips = () => {
    const genre = useDiscoverGenre();
    const setGenre = useSetDiscoverGenre();
    const genres = useLbBotDeezerGenres().data?.genres ?? [];
    if (genres.length === 0) return null;
    return (
        <div className={styles.chips}>
            {genres.map((row) => (
                <button
                    aria-pressed={row.id === genre}
                    className={clsx(chipStyles.chip, styles.chip)}
                    key={row.id}
                    onClick={() => setGenre(row.id)}
                    type="button"
                >
                    {row.name}
                </button>
            ))}
        </div>
    );
};
