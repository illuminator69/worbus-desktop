import { useMove } from '@mantine/hooks';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { deletePreset, savePreset, useCustomPresets } from './custom-presets';
import { type Equalizer } from './use-equalizer';

import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { NumberInput } from '/@/shared/components/number-input/number-input';
import { Select } from '/@/shared/components/select/select';
import { Slider } from '/@/shared/components/slider/slider';
import { Stack } from '/@/shared/components/stack/stack';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { Text } from '/@/shared/components/text/text';

// The controls of the equalizer, drawn by the player's menu (equalizer-panel.tsx) and by Settings
// (eq-settings.tsx).

const BAND_LABELS = [
    '31.5',
    '63',
    '125',
    '250',
    '500',
    '1k',
    '2k',
    '3k',
    '4k',
    '6.3k',
    '10k',
    '16k',
];

const EQ_MIN = -12;
const EQ_MAX = 12;
const EQ_STEP = 0.5;

// ─── Built-in EQ presets ──────────────────────────────────────────────────────
const EQ_PRESETS: Record<string, number[]> = {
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

const LS_EQ_PRESETS = 'feishin_eq_custom_presets';

// ─── Vertical EQ band slider ──────────────────────────────────────────────────
// Mantine v8 does not include orientation="vertical" on Slider.
// We use useMove from @mantine/hooks (the Mantine-recommended approach for
// vertical sliders in v8) so drag direction is correct: dragging up
// increases the value, dragging down decreases it.
// Styling uses the same CSS variables as the existing Slider module CSS
// so it inherits the app theme correctly.
const TRACK_H = 120; // px: rendered height of the vertical track
const THUMB_R = 6; // px: thumb radius

function EqBandSlider({
    fill,
    gain,
    label,
    onChangeEnd,
}: {
    fill?: boolean;
    gain: number;
    label: string;
    onChangeEnd: (v: number) => void;
}) {
    // currentGain drives the live visual during dragging.
    // It is synced from the `gain` prop when external changes arrive
    // (preset applied, reset).
    const [currentGain, setCurrentGain] = useState(gain);
    const currentGainRef = useRef(currentGain);

    // Stable ref so onScrubEnd always calls the latest onChangeEnd even
    // though useMove's refCallback closes over the initial handlers object.
    const onChangeEndRef = useRef(onChangeEnd);

    useEffect(() => {
        setCurrentGain(gain);
        currentGainRef.current = gain;
    }, [gain]);

    useEffect(() => {
        onChangeEndRef.current = onChangeEnd;
    }, [onChangeEnd]);

    // handleMove must be stable (empty deps) so useMove's internal
    // refCallback is only created once and listeners are not re-bound
    // on every render.
    const handleMove = useCallback(({ y }: { x: number; y: number }) => {
        // useMove gives y=0 at the top of the element and y=1 at the bottom.
        // Invert so dragging upward increases the value.
        const raw = EQ_MAX - y * (EQ_MAX - EQ_MIN);
        const stepped = Math.round(raw / EQ_STEP) * EQ_STEP;
        const clamped = Math.max(EQ_MIN, Math.min(EQ_MAX, stepped));
        setCurrentGain(clamped);
        currentGainRef.current = clamped;
    }, []);

    const { active, ref } = useMove(handleMove, {
        onScrubEnd: () => {
            // Access ref so the latest onChangeEnd is called even though
            // this handler was captured in the initial closure.
            onChangeEndRef.current(currentGainRef.current);
        },
    });

    // Percentage from bottom: 0 = min (-12dB), 100 = max (+12dB)
    const thumbPct = ((currentGain - EQ_MIN) / (EQ_MAX - EQ_MIN)) * 100;
    const zeroPct = ((0 - EQ_MIN) / (EQ_MAX - EQ_MIN)) * 100; // 50 for ±12 range

    // Fill spans between zero line and thumb, regardless of direction
    const fillBottomPct = Math.min(thumbPct, zeroPct);
    const fillTopPct = 100 - Math.max(thumbPct, zeroPct);

    return (
        <Stack align="center" gap={4} style={fill ? { flex: '1 1 0', minWidth: 0 } : undefined}>
            {/* Manual value input, keyed on gain prop so it remounts
            when an external change arrives (preset, reset) */}
            <NumberInput
                aria-label={`${label} Hz`}
                defaultValue={gain}
                hideControls
                key={gain}
                max={EQ_MAX}
                min={EQ_MIN}
                onBlur={(e) => {
                    const val = parseFloat(e.currentTarget.value);
                    if (!isNaN(val)) {
                        const clamped = Math.max(EQ_MIN, Math.min(EQ_MAX, val));
                        setCurrentGain(clamped);
                        currentGainRef.current = clamped;
                        onChangeEndRef.current(clamped);
                    }
                }}
                onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                }}
                size="xs"
                step={EQ_STEP}
                w={fill ? '100%' : 52}
            />

            {/* Vertical track: useMove attaches pointer listeners here */}
            <div
                ref={ref}
                style={{
                    background: 'var(--mantine-color-default-border)',
                    borderRadius: 4,
                    cursor: active ? 'grabbing' : 'grab',
                    height: TRACK_H,
                    position: 'relative',
                    userSelect: 'none',
                    width: 8,
                }}
            >
                {/* Coloured fill between the zero line and the thumb */}
                <div
                    style={{
                        background: 'var(--mantine-color-blue-filled)',
                        borderRadius: 2,
                        bottom: `${fillBottomPct}%`,
                        left: 1,
                        position: 'absolute',
                        right: 1,
                        top: `${fillTopPct}%`,
                    }}
                />

                {/* Zero-line tick mark */}
                <div
                    style={{
                        background: 'var(--mantine-color-gray-5)',
                        bottom: `${zeroPct}%`,
                        height: 1,
                        left: -2,
                        position: 'absolute',
                        right: -2,
                    }}
                />

                {/* Thumb: centre is at thumbPct% from the bottom */}
                <div
                    style={{
                        // bottom: calc(thumbPct% - THUMB_R) places the
                        // thumb centre exactly at thumbPct% of track height
                        background: 'var(--theme-colors-foreground)',
                        border: '2px solid var(--mantine-color-default-border)',
                        borderRadius: '50%',
                        bottom: `calc(${thumbPct}% - ${THUMB_R}px)`,
                        height: THUMB_R * 2,
                        left: '50%',
                        pointerEvents: 'none',
                        position: 'absolute',
                        transform: 'translateX(-50%)',
                        width: THUMB_R * 2,
                    }}
                />
            </div>

            {/* Frequency label */}
            <Text isMuted size="xs" style={{ textAlign: 'center' }}>
                {label}
            </Text>
        </Stack>
    );
}

/** Pick a preset; delete one of your own. `withinPortal={false}` inside a popover, or a pick closes it. */
export const EqPresets = ({ eq, withinPortal }: { eq: Equalizer; withinPortal?: boolean }) => {
    const { t } = useTranslation();
    const customEqPresets = useCustomPresets<number[]>(LS_EQ_PRESETS);

    const eqPresetSelectData = [
        {
            group: t('setting.equalizerPresetGroupBuiltIn'),
            items: Object.keys(EQ_PRESETS).map((name) => ({ label: name, value: name })),
        },
        ...(Object.keys(customEqPresets).length > 0
            ? [
                  {
                      group: t('setting.equalizerPresetGroupCustom'),
                      items: Object.keys(customEqPresets).map((name) => ({
                          label: name,
                          value: name,
                      })),
                  },
              ]
            : []),
    ];

    return (
        <Group gap="xs">
            <Select
                aria-label={t('setting.equalizerPreset')}
                clearable
                comboboxProps={{ withinPortal }}
                data={eqPresetSelectData}
                onChange={(name) => {
                    if (!name) return;
                    const preset = customEqPresets[name] ?? EQ_PRESETS[name];
                    if (preset) eq.applyEqPreset(preset);
                }}
                placeholder={t('setting.equalizerPresetSelectPlaceholder')}
                searchable
                value={null}
                w={180}
            />
            {Object.keys(customEqPresets).length > 0 && (
                <Select
                    clearable
                    comboboxProps={{ withinPortal }}
                    data={Object.keys(customEqPresets).map((name) => ({
                        label: name,
                        value: name,
                    }))}
                    onChange={(name) => {
                        if (name) deletePreset(LS_EQ_PRESETS, name);
                    }}
                    placeholder={t('setting.equalizerPresetDeletePlaceholder')}
                    value={null}
                    w={180}
                />
            )}
        </Group>
    );
};

export const EqSavePreset = ({ eq }: { eq: Equalizer }) => {
    const { t } = useTranslation();
    const [name, setName] = useState('');

    const save = () => {
        const trimmed = name.trim();
        if (!trimmed) return;
        savePreset(
            LS_EQ_PRESETS,
            trimmed,
            eq.equalizer.bands.map((b) => b.gain),
        );
        setName('');
    };

    return (
        <Group gap="xs" wrap="nowrap">
            <TextInput
                aria-label={t('setting.equalizerSavePreset')}
                onChange={(e) => setName(e.currentTarget.value)}
                onKeyDown={(e) => {
                    if (e.key === 'Enter') save();
                }}
                placeholder={t('setting.equalizerPresetNamePlaceholder')}
                value={name}
                w={180}
            />
            <Button disabled={!name.trim()} onClick={save} variant="subtle">
                {t('common.save')}
            </Button>
        </Group>
    );
};

export const EqPreamp = ({ eq }: { eq: Equalizer }) => {
    const { t } = useTranslation();

    return (
        <Group gap="xs">
            <Slider
                label={(v) => `${v > 0 ? '+' : ''}${v} dB`}
                max={EQ_MAX}
                min={EQ_MIN}
                onChange={eq.handlePreampChange}
                onChangeEnd={eq.handlePreampChangeEnd}
                step={EQ_STEP}
                thumbLabel={t('setting.equalizerPreamp')}
                value={eq.equalizer.preamp}
                w={200}
            />
            {/* Manual preamp input */}
            <NumberInput
                aria-label={t('setting.equalizerPreamp')}
                hideControls
                max={EQ_MAX}
                min={EQ_MIN}
                onBlur={(e) => {
                    const val = parseFloat(e.currentTarget.value);
                    if (!isNaN(val)) {
                        const clamped = Math.max(EQ_MIN, Math.min(EQ_MAX, val));
                        eq.handlePreampChangeEnd(clamped);
                    }
                }}
                onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                }}
                rightSection={
                    <Text isMuted size="xs">
                        dB
                    </Text>
                }
                size="sm"
                step={EQ_STEP}
                value={eq.equalizer.preamp}
                w={70}
            />
            <Button onClick={eq.handleResetEq} variant="subtle">
                {t('common.reset')}
            </Button>
        </Group>
    );
};

/**
 * EqBandSlider uses useMove for the vertical drag (up = higher, down = lower); the number above each
 * band takes an exact value. `fill` spreads the bands over the row's width, whatever it is.
 */
export const EqBands = ({ eq, fill }: { eq: Equalizer; fill?: boolean }) => (
    <Group align="flex-end" gap={2} wrap="nowrap">
        {eq.equalizer.bands.map((band, i) => (
            <EqBandSlider
                fill={fill}
                gain={band.gain}
                key={band.freq}
                label={BAND_LABELS[i] ?? String(band.freq)}
                onChangeEnd={(v) => eq.handleBandChangeEnd(i, v)}
            />
        ))}
    </Group>
);
