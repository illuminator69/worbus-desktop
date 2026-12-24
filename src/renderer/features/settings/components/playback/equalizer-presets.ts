// The equalizer's presets as its preset field offers them (equalizer-parts.tsx, in the player's menu
// and in Settings). Which one is on is read from the bands, never stored: it holds after a restart,
// and a band moved by hand is no preset's any more.

const BUILT_IN: Record<string, number[]> = {
    Acoustic: [2, 2, 3, 2, 1, 0, 1, 2, 2, 2, 2, 1],
    'Bass Boost': [6, 5, 4, 2, 1, 0, 0, 0, 0, 0, 0, 0],
    'Bass Cut': [-6, -5, -4, -2, -1, 0, 0, 0, 0, 0, 0, 0],
    Classical: [0, 0, 0, 0, 0, 0, -1, -1, 0, 0, 0, -3],
    Electronic: [4, 3, 1, 0, -1, 0, 1, 0, 0, 2, 3, 4],
    Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    'Hip-Hop': [5, 4, 2, 1, 0, -1, 0, 1, 0, 1, 2, 3],
    Jazz: [2, 1, 0, 1, 2, 2, 1, 0, 0, 1, 2, 2],
    Loudness: [5, 3, 1, 0, -1, -2, -2, -1, 0, 1, 3, 6],
    Pop: [-1, 0, 2, 3, 3, 2, 0, -1, -1, 0, 0, 0],
    Rock: [3, 2, 1, 0, -1, 0, 1, 2, 2, 2, 3, 3],
    'Treble Boost': [0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 5, 6],
    'Treble Cut': [0, 0, 0, 0, 0, 0, -1, -2, -3, -4, -5, -6],
    'V-Shape': [5, 3, 1, 0, -1, -2, -2, -1, 0, 1, 3, 5],
    'Vocal Boost': [-1, 0, 1, 2, 3, 4, 4, 3, 2, 1, 0, -1],
};

type Presets = Record<string, number[]>;

// One of your own may have a built-in's name: the field's values must still differ.
const OWN = 'own:';
const BUILT = 'built-in:';

const entries = (own: Presets): [string, number[]][] => [
    ...Object.entries(own).map(([name, gains]): [string, number[]] => [OWN + name, gains]),
    ...Object.entries(BUILT_IN).map(([name, gains]): [string, number[]] => [BUILT + name, gains]),
];

/** The field's groups: your own first. */
export const presetGroups = (own: Presets, words: { builtIn: string; own: string }) => {
    const group = (label: string, prefix: string, presets: Presets) => ({
        group: label,
        items: Object.keys(presets).map((name) => ({ label: name, value: prefix + name })),
    });
    return [
        ...(Object.keys(own).length > 0 ? [group(words.own, OWN, own)] : []),
        group(words.builtIn, BUILT, BUILT_IN),
    ];
};

/** The bands of a field's value. */
export const presetGains = (value: string, own: Presets): number[] | undefined =>
    entries(own).find(([key]) => key === value)?.[1];

/** Every preset puts the pre-amp here. */
export const PRESET_PREAMP = 0;

/** The preset this sound is, or null: your own before a built-in one with the same bands. */
export const presetOf = (gains: readonly number[], preamp: number, own: Presets): null | string => {
    if (preamp !== PRESET_PREAMP) return null;
    const found = entries(own).find(
        ([, preset]) =>
            Array.isArray(preset) && gains.every((gain, band) => gain === (preset[band] ?? 0)),
    );
    return found?.[0] ?? null;
};
