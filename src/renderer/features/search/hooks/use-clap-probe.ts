import { useQuery } from '@tanstack/react-query';

import { clapAvailableKey, type ClapHub } from '/@/renderer/features/discover/clap-available-key';
import { fetchClapProbe } from '/@/renderer/features/player/auto-dj/audio-muse-source';
import { useAudioMuseSettings } from '/@/renderer/store';
import { useHubSetUp } from '/@/renderer/store/hub-set-up';
import { useHubConnected } from '/@/renderer/store/hub.store';
import { useSettingsStore } from '/@/renderer/store/settings.store';

/** The hub settings the probe's answer depends on (B-321). */
const useClapHub = (): ClapHub => {
    const setUp = useHubSetUp();
    const url = useSettingsStore((state) => state.hub.url);
    return { setUp, url };
};

/**
 * The one probe behind "Search by sound": usable, or why not (the search field, the settings page).
 * Keyed so that a change of hub or sign-in asks again, and a reconnect re-probes. Until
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
