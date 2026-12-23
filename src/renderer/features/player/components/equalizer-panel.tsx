import { useTranslation } from 'react-i18next';

import styles from './equalizer-panel.module.css';

import { Fold } from '/@/renderer/features/motion/fold';
import {
    EqBands,
    EqPreamp,
    EqPresets,
    EqSavePreset,
} from '/@/renderer/features/settings/components/playback/equalizer-parts';
import { useEqualizer } from '/@/renderer/features/settings/components/playback/use-equalizer';
import { Group } from '/@/shared/components/group/group';
import { Stack } from '/@/shared/components/stack/stack';
import { Switch } from '/@/shared/components/switch/switch';

/**
 * The equalizer, inside the player bar's More menu, so the sound changes where it plays. The
 * compressor is in Settings, over the same stored values.
 */
export const EqualizerPanel = () => {
    const { t } = useTranslation();
    const eq = useEqualizer();

    return (
        <div className={styles.panel}>
            <Switch
                checked={eq.equalizer.enabled}
                label={t('setting.equalizer')}
                onChange={(e) => eq.handleEqToggle(e.currentTarget.checked)}
            />
            <Fold name="equalizer" open={eq.equalizer.enabled}>
                <Stack gap="md" pt="md">
                    <Group gap="xs" justify="space-between">
                        <EqPresets eq={eq} withinPortal={false} />
                        <EqSavePreset eq={eq} />
                    </Group>
                    <Group gap="sm">
                        <span>{t('setting.equalizerPreamp')}</span>
                        <EqPreamp eq={eq} />
                    </Group>
                    <EqBands eq={eq} fill />
                </Stack>
            </Fold>
        </div>
    );
};
