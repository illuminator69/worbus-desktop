import { useEffect, useState } from 'react';

import { queryKeys } from '/@/renderer/api/query-keys';
import { restoreSavedLyrics } from '/@/renderer/features/lyrics/store/app-lyrics-store';
import { queryClient } from '/@/renderer/lib/react-query';

/**
 * Bring a song's saved lyrics into the query cache; true once that was tried. The lyrics query waits
 * for it, so saved lyrics are shown without a request, and offline, where a query does not run.
 */
export const useSavedLyrics = (
    serverId: string | undefined,
    songId: string | undefined,
): boolean => {
    const key = serverId && songId ? `${serverId}/${songId}` : null;
    const [lookedUp, setLookedUp] = useState<null | string>(null);

    useEffect(() => {
        if (!key || !serverId || !songId) return;
        let current = true;
        void restoreSavedLyrics(serverId, songId).then(() => {
            if (current) setLookedUp(key);
        });
        return () => {
            current = false;
        };
    }, [key, serverId, songId]);

    if (!serverId || !songId) return false;
    // In memory already: shown in the first frame, without a spinner before it.
    const inMemory = queryClient.getQueryData(queryKeys.songs.lyrics(serverId, { songId }));
    return inMemory !== undefined || lookedUp === key;
};
