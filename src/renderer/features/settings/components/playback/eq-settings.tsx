import { memo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { deletePreset, savePreset, useCustomPresets } from './custom-presets';
import { EqBands, EqPreamp, EqPresets, EqSavePreset } from './equalizer-parts';
import { type CompressorSettings } from './mpv-audio-filters';
import { useEqualizer } from './use-equalizer';

import {
    SettingOption,
    SettingsSection,
} from '/@/renderer/features/settings/components/settings-section';
import { usePlaybackSettings, useSettingsStoreActions } from '/@/renderer/store/settings.store';
import { Button } from '/@/shared/components/button/button';
import { Divider } from '/@/shared/components/divider/divider';
import { Group } from '/@/shared/components/group/group';
import { NumberInput } from '/@/shared/components/number-input/number-input';
import { Select } from '/@/shared/components/select/select';
import { Slider } from '/@/shared/components/slider/slider';
import { Switch } from '/@/shared/components/switch/switch';
import { TextInput } from '/@/shared/components/text-input/text-input';
import { Text } from '/@/shared/components/text/text';
import { PlayerType } from '/@/shared/types/types';

// ─── Built-in compressor presets ─────────────────────────────────────────────
type CompressorPreset = Omit<CompressorSettings, 'enabled'>;
const COMP_PRESETS: Record<string, CompressorPreset> = {
    Broadcast: { attack: 15, knee: 3, makeup: 6, ratio: 5, release: 200, threshold: -20 },
    Default: { attack: 20, knee: 2.83, makeup: 6, ratio: 4, release: 250, threshold: -24 },
    Gentle: { attack: 50, knee: 6, makeup: 2, ratio: 1.5, release: 500, threshold: -15 },
    Heavy: { attack: 10, knee: 2, makeup: 8, ratio: 8, release: 150, threshold: -30 },
    Light: { attack: 30, knee: 4, makeup: 3, ratio: 2, release: 400, threshold: -18 },
    Limiter: { attack: 1, knee: 1, makeup: 0, ratio: 20, release: 100, threshold: -3 },
    'Loud Master': { attack: 5, knee: 2, makeup: 10, ratio: 6, release: 100, threshold: -28 },
    Moderate: { attack: 20, knee: 3, makeup: 5, ratio: 4, release: 300, threshold: -24 },
};

const LS_COMP_PRESETS = 'feishin_comp_custom_presets';

export const EqSettings = memo(() => {
    const { t } = useTranslation();
    const settings = usePlaybackSettings();
    const { setSettings } = useSettingsStoreActions();
    const eq = useEqualizer();
    const { applyFilters } = eq;
    const customCompPresets = useCustomPresets<CompressorPreset>(LS_COMP_PRESETS);
    const [saveCompName, setSaveCompName] = useState('');

    // ── Compressor handlers ───────────────────────────────────────────────────
    const handleCompToggle = (enabled: boolean) => {
        const newComp = { ...settings.compressor, enabled };
        setSettings({ playback: { compressor: newComp } });
        applyFilters(settings.equalizer, newComp);
    };

    const handleCompChangeEnd = (key: keyof CompressorSettings, value: number) => {
        const newComp = { ...settings.compressor, [key]: value };
        setSettings({ playback: { compressor: newComp } });
        applyFilters(settings.equalizer, newComp);
    };

    const applyCompPreset = (preset: CompressorPreset) => {
        const newComp = { ...settings.compressor, ...preset };
        setSettings({ playback: { compressor: newComp } });
        applyFilters(settings.equalizer, newComp);
    };

    const handleSaveCompPreset = () => {
        const name = saveCompName.trim();
        if (!name) return;
        const rest = Object.fromEntries(
            Object.entries(settings.compressor).filter(([key]) => key !== 'enabled'),
        ) as CompressorPreset;
        savePreset(LS_COMP_PRESETS, name, rest);
        setSaveCompName('');
    };

    const handleResetComp = () => {
        const newComp = {
            attack: 20,
            enabled: settings.compressor.enabled,
            knee: 2.83,
            makeup: 6,
            ratio: 4,
            release: 250,
            threshold: -24,
        };
        setSettings({ playback: { compressor: newComp } });
        applyFilters(settings.equalizer, newComp);
    };

    // ── Preset select data ────────────────────────────────────────────────────
    const compPresetSelectData = [
        {
            group: t('setting.equalizerPresetGroupBuiltIn'),
            items: Object.keys(COMP_PRESETS).map((name) => ({ label: name, value: name })),
        },
        ...(Object.keys(customCompPresets).length > 0
            ? [
                  {
                      group: t('setting.equalizerPresetGroupCustom'),
                      items: Object.keys(customCompPresets).map((name) => ({
                          label: name,
                          value: name,
                      })),
                  },
              ]
            : []),
    ];

    // ── EQ SettingsSection options ────────────────────────────────────────────
    const eqOptions: SettingOption[] = [
        {
            control: (
                <Switch
                    checked={eq.equalizer.enabled}
                    onChange={(e) => eq.handleEqToggle(e.currentTarget.checked)}
                />
            ),
            description:
                settings.type === PlayerType.LOCAL
                    ? t('setting.equalizer', { context: 'descriptionMpv' })
                    : t('setting.equalizer', { context: 'descriptionWebAudio' }),
            title: t('setting.equalizer'),
        },
        ...(eq.equalizer.enabled
            ? ([
                  {
                      control: <EqPresets eq={eq} />,
                      description: t('setting.equalizerPreset', { context: 'description' }),
                      title: t('setting.equalizerPreset'),
                  },
                  {
                      control: <EqSavePreset eq={eq} />,
                      description: t('setting.equalizerSavePreset', { context: 'description' }),
                      title: t('setting.equalizerSavePreset'),
                  },
                  {
                      control: <EqPreamp eq={eq} />,
                      description: t('setting.equalizerPreamp', { context: 'description' }),
                      title: t('setting.equalizerPreamp'),
                  },
                  {
                      control: <EqBands eq={eq} />,
                      description: t('setting.equalizerBands', { context: 'description' }),
                      title: t('setting.equalizerBands'),
                  },
              ] as SettingOption[])
            : []),
    ];

    // ── Compressor param definitions ──────────────────────────────────────────
    const compParams: {
        description: string;
        key: keyof CompressorSettings;
        max: number;
        min: number;
        step: number;
        title: string;
        unit: string;
    }[] = [
        {
            description: t('setting.compressorThreshold', { context: 'description' }),
            key: 'threshold',
            max: 0,
            min: -60,
            step: 1,
            title: t('setting.compressorThreshold'),
            unit: 'dB',
        },
        {
            description: t('setting.compressorRatio', { context: 'description' }),
            key: 'ratio',
            max: 20,
            min: 1,
            step: 0.5,
            title: t('setting.compressorRatio'),
            unit: ':1',
        },
        {
            description: t('setting.compressorAttack', { context: 'description' }),
            key: 'attack',
            max: 2000,
            min: 0.1,
            step: 1,
            title: t('setting.compressorAttack'),
            unit: 'ms',
        },
        {
            description: t('setting.compressorRelease', { context: 'description' }),
            key: 'release',
            max: 9000,
            min: 1,
            step: 10,
            title: t('setting.compressorRelease'),
            unit: 'ms',
        },
        {
            description: t('setting.compressorMakeupGain', { context: 'description' }),
            key: 'makeup',
            max: 30,
            min: 0,
            step: 0.5,
            title: t('setting.compressorMakeupGain'),
            unit: 'dB',
        },
        {
            description: t('setting.compressorKnee', { context: 'description' }),
            key: 'knee',
            max: 10,
            min: 1,
            step: 0.5,
            title: t('setting.compressorKnee'),
            unit: 'dB',
        },
    ];

    // ── Compressor SettingsSection options ────────────────────────────────────
    const compressorOptions: SettingOption[] = [
        {
            control: (
                <Switch
                    checked={settings.compressor.enabled}
                    onChange={(e) => handleCompToggle(e.currentTarget.checked)}
                />
            ),
            description:
                settings.type === PlayerType.LOCAL
                    ? t('setting.compressor', { context: 'descriptionMpv' })
                    : t('setting.compressor', { context: 'descriptionWebAudio' }),
            title: t('setting.compressor'),
        },
        ...(settings.compressor.enabled
            ? ([
                  {
                      control: (
                          <Group gap="xs">
                              <Select
                                  clearable
                                  data={compPresetSelectData}
                                  onChange={(name) => {
                                      if (!name) return;
                                      const preset = customCompPresets[name] ?? COMP_PRESETS[name];
                                      if (preset) applyCompPreset(preset);
                                  }}
                                  placeholder={t('setting.equalizerPresetSelectPlaceholder')}
                                  searchable
                                  value={null}
                                  w={180}
                              />
                              {Object.keys(customCompPresets).length > 0 && (
                                  <Select
                                      clearable
                                      data={Object.keys(customCompPresets).map((name) => ({
                                          label: name,
                                          value: name,
                                      }))}
                                      onChange={(name) => {
                                          if (name) deletePreset(LS_COMP_PRESETS, name);
                                      }}
                                      placeholder={t('setting.equalizerPresetDeletePlaceholder')}
                                      value={null}
                                      w={160}
                                  />
                              )}
                          </Group>
                      ),
                      description: t('setting.compressorPreset', { context: 'description' }),
                      title: t('setting.equalizerPreset'),
                  },
                  {
                      control: (
                          <Group gap="xs">
                              <TextInput
                                  onChange={(e) => setSaveCompName(e.currentTarget.value)}
                                  onKeyDown={(e) => {
                                      if (e.key === 'Enter') handleSaveCompPreset();
                                  }}
                                  placeholder={t('setting.equalizerPresetNamePlaceholder')}
                                  value={saveCompName}
                                  w={180}
                              />
                              <Button
                                  disabled={!saveCompName.trim()}
                                  onClick={handleSaveCompPreset}
                                  variant="subtle"
                              >
                                  {t('common.save')}
                              </Button>
                          </Group>
                      ),
                      description: t('setting.compressorSavePreset', { context: 'description' }),
                      title: t('setting.equalizerSavePreset'),
                  },
                  // One SettingOption per compressor parameter — Slider + NumberInput
                  ...compParams.map(({ description, key, max, min, step, title, unit }) => ({
                      control: (
                          <Group align="center" gap="xs">
                              <Slider
                                  label={(v) => `${v}${unit}`}
                                  max={max}
                                  min={min}
                                  onChange={(v) => {
                                      setSettings({
                                          playback: {
                                              compressor: { ...settings.compressor, [key]: v },
                                          },
                                      });
                                  }}
                                  onChangeEnd={(v) => handleCompChangeEnd(key, v)}
                                  step={step}
                                  value={settings.compressor[key] as number}
                                  w={200}
                              />
                              {/* Manual value input — remounts with new defaultValue
                       when settings change (preset applied, slider moved) */}
                              <NumberInput
                                  hideControls
                                  max={max}
                                  min={min}
                                  onBlur={(e) => {
                                      const val = parseFloat(e.currentTarget.value);
                                      if (!isNaN(val)) {
                                          const clamped = Math.max(min, Math.min(max, val));
                                          handleCompChangeEnd(key, clamped);
                                      }
                                  }}
                                  onKeyDown={(e) => {
                                      if (e.key === 'Enter') e.currentTarget.blur();
                                  }}
                                  rightSection={
                                      <Text isMuted size="xs">
                                          {unit}
                                      </Text>
                                  }
                                  size="sm"
                                  step={step}
                                  value={settings.compressor[key] as number}
                                  w={80}
                              />
                          </Group>
                      ),
                      description,
                      title,
                  })),
                  {
                      control: (
                          <Button onClick={handleResetComp} variant="subtle">
                              {t('common.resetToDefault')}
                          </Button>
                      ),
                      description: t('setting.compressorReset', { context: 'description' }),
                      title: t('common.reset'),
                  },
              ] as SettingOption[])
            : []),
    ];

    return (
        <>
            <Divider />
            <SettingsSection options={eqOptions} title={t('setting.equalizer')} />
            <Divider />
            <SettingsSection options={compressorOptions} title={t('setting.compressor')} />
        </>
    );
});
