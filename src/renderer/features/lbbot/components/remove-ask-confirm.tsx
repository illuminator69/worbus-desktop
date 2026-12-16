import { closeAllModals, openModal } from '@mantine/modals';
import { useTranslation } from 'react-i18next';

import { ConfirmModal } from '/@/shared/components/modal/modal';
import { Text } from '/@/shared/components/text/text';

/**
 * B-507: an admin's Remove on a wishlist row other people asked for says how many of them it
 * takes along, and waits for a yes. A row only the admin asked for goes at once (the caller does
 * not open this).
 */
const RemoveAskConfirm = ({
    count,
    onConfirm,
    title,
}: {
    count: number;
    onConfirm: () => void;
    title: string;
}) => {
    const { t } = useTranslation();
    return (
        <ConfirmModal
            labels={{ cancel: t('common.cancel'), confirm: t('naviConnect.wishlist.remove') }}
            onConfirm={() => {
                closeAllModals();
                onConfirm();
            }}
        >
            <Text>{t('naviConnect.asks.removeConfirm', { count, title })}</Text>
        </ConfirmModal>
    );
};

export const confirmRemoveAsk = (args: {
    count: number;
    onConfirm: () => void;
    removeLabel: string;
    title: string;
}) =>
    openModal({
        children: (
            <RemoveAskConfirm count={args.count} onConfirm={args.onConfirm} title={args.title} />
        ),
        title: args.removeLabel,
    });
