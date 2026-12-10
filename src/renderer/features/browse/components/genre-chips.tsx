import {
    useDiscoverGenre,
    useSetDiscoverGenre,
} from '/@/renderer/features/discover/discover-genre.store';
import { useLbBotDeezerGenres } from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';

/** Deezer's genre chips, the one genre both Deezer pages and rows share. Nothing when the hub has none. */
export const GenreChips = () => {
    const genre = useDiscoverGenre();
    const setGenre = useSetDiscoverGenre();
    const genres = useLbBotDeezerGenres().data?.genres ?? [];
    if (genres.length === 0) return null;
    return (
        <Group gap="xs" wrap="wrap">
            {genres.map((row) => (
                <Button
                    key={row.id}
                    onClick={() => setGenre(row.id)}
                    size="compact-sm"
                    variant={row.id === genre ? 'filled' : 'subtle'}
                >
                    {row.name}
                </Button>
            ))}
        </Group>
    );
};
