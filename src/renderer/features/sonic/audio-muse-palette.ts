import type { StationBinding } from '/@/renderer/features/player/station/station-logic';
import type { StationMode } from '/@/renderer/features/player/station/station-logic';

/**
 * What the queue chip says, from the station store and never from settings (I-040): the radio
 * or Your mix the queue belongs to, as the hub named it, with its character and, when Navidrome
 * rather than AudioMuse answered, "via Navidrome"; nothing for a queue no station touches (without
 * the engine the Autoplay chip or switch beside it says all there is).
 */
export interface QueueSourceChip {
    label: string;
}

export const describeQueueSource = (args: {
    bound: null | StationBinding;
    characterLabel: (id: StationBinding['character']) => string;
    labels: { viaNavidrome: string };
    mode: StationMode;
    stationName: (bound: StationBinding) => string;
}): null | QueueSourceChip => {
    if (args.mode === 'fallback' || !args.bound) return null;
    const parts = [args.stationName(args.bound), args.characterLabel(args.bound.character)];
    if (args.bound.engine === 'tier1') parts.push(args.labels.viaNavidrome);
    return { label: parts.join(' · ') };
};
