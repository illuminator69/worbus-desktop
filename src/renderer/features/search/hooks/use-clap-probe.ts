import { useQuery } from '@tanstack/react-query';

import { clapAvailableKey } from '/@/renderer/features/discover/clap-available-key';
import { useClapHub } from '/@/renderer/features/discover/use-discover-capabilities';
import { fetchClapProbe } from '/@/renderer/features/player/auto-dj/audio-muse-source';
import { useAudioMuseSettings } from '/@/renderer/store';
import { useHubConnected } from '/@/renderer/store/hub.store';

/**
 * The one probe behind "Search by sound": usable, or why not. Keyed like the Discover capability probe
 * (so a change of hub or sign-in asks again) plus the hub's connection, so a reconnect re-probes. Until
 * it answers, `data` is undefined and the row stays hidden: never "available" by default.
 */
export const useClapProbe = () => {
    const audioMuse = useAudioMuseSettings();
    const clapHub = useClapHub();
    const connected = useHubConnected();
    return useQuery({
        gcTime: Infinity,
        queryFn: () => fetchClapProbe(audioMuse),
        queryKey: [...clapAvailableKey(audioMuse, clapHub), 'probe', connected] as const,
        refetchOnWindowFocus: false,
        staleTime: 60 * 60 * 1000,
    });
};
