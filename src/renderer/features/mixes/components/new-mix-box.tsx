import { useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { MixForm } from '/@/renderer/features/mixes/components/mix-form';
import { MixRecipe } from '/@/renderer/features/mixes/mix-recipe';
import { PageBox } from '/@/renderer/features/page-box/page-box';
import { pageBoxes } from '/@/renderer/features/page-box/page-boxes';

/** New mix, at the top of the page: the saved mix appears first in the list, right under it. */
export const NewMixBox = ({
    boxKey,
    connected,
    onSave,
}: {
    boxKey: string;
    connected: boolean;
    onSave: (mix: MixRecipe) => void;
}) => {
    const { t } = useTranslation();
    const search = useRef<HTMLElement>(null);
    return (
        <PageBox above boxKey={boxKey} focusFirst={search} title={t('naviConnect.mixes.new')}>
            <MixForm
                connected={connected}
                onCancel={() => pageBoxes.close(boxKey)}
                onSubmit={onSave}
                searchRef={search}
            />
        </PageBox>
    );
};
