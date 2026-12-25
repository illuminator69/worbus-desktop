import isElectron from 'is-electron';
import { memo, useEffect, useState } from 'react';

import { KEYWORDS } from '/@/renderer/features/settings/components/settings-keywords';
import {
    SettingOption,
    SettingsSection,
} from '/@/renderer/features/settings/components/settings-section';
import { openUpdateModal } from '/@/renderer/features/updates/update-modal';
import { useUpdateStore } from '/@/renderer/features/updates/update-store';
import { Button } from '/@/shared/components/button/button';
import { Switch } from '/@/shared/components/switch/switch';
import { UpdateCheckAnswer } from '/@/shared/types/updates';
import { settingsStatusLine } from '/@/shared/utils/update-rules';

// Update popups (I-086): the switch, Check now, and what the download is doing. Desktop only: the
// web build has no updater.

const checkLine = (answer: null | UpdateCheckAnswer): string => {
    if (answer?.kind === 'none') return `You have the latest version (${answer.current}).`;
    if (answer?.kind === 'failed') return `Couldn't check: ${answer.reason}`;
    if (answer?.kind === 'available') return `Worbus ${answer.offer.version} is available.`;
    return '';
};

const UpdateSettingsDesktop = () => {
    const [popupsOn, setPopupsOn] = useState<boolean | null>(null);
    const [checking, setChecking] = useState(false);
    const answer = useUpdateStore((s) => s.answer);
    const progress = useUpdateStore((s) => s.progress);

    useEffect(() => {
        let live = true;
        void window.api.updates.autoGet().then((on) => live && setPopupsOn(on));
        return () => {
            live = false;
        };
    }, []);

    const checkNow = async () => {
        setChecking(true);
        try {
            const next = await window.api.updates.check(true);
            const { setAnswer, setOffer } = useUpdateStore.getState();
            setAnswer(next);
            if (next.kind === 'available') {
                setOffer(next.offer);
                openUpdateModal();
            }
        } finally {
            setChecking(false);
        }
    };

    const status = settingsStatusLine(null, progress);
    const options: SettingOption[] = [
        {
            control: (
                <Switch
                    checked={popupsOn ?? true}
                    disabled={popupsOn === null}
                    onChange={(e) => {
                        const on = e.currentTarget.checked;
                        setPopupsOn(on);
                        void window.api.updates.autoSet(on);
                    }}
                />
            ),
            description:
                'Worbus looks for a newer published release when it starts and once a day, and asks before downloading it.',
            keywords: KEYWORDS.updates,
            title: 'Show a popup when a new version is out',
        },
        {
            control: (
                <Button loading={checking} onClick={() => void checkNow()} variant="default">
                    Check now
                </Button>
            ),
            description:
                status || checkLine(answer) || 'Asks GitHub for the newest published Worbus.',
            title: 'Check for updates',
        },
    ];

    return <SettingsSection options={options} title="Updates" />;
};

export const UpdateSettings = memo(() => (isElectron() ? <UpdateSettingsDesktop /> : null));
