import { useTranslation } from 'react-i18next';

import { ActionIcon, ActionIconProps } from '/@/shared/components/action-icon/action-icon';

interface MoreButtonProps extends ActionIconProps {}

export const MoreButton = ({ ...props }: MoreButtonProps) => {
    const { t } = useTranslation();
    return (
        <ActionIcon
            aria-label={t('action.moreOptions')}
            icon="ellipsisHorizontal"
            iconProps={{
                size: 'lg',
                ...props.iconProps,
            }}
            variant="subtle"
            {...props}
        />
    );
};
