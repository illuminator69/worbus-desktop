import { closeAllModals, openModal } from '@mantine/modals';

import { DOWNLOAD_ANYWAY } from '/@/renderer/features/lbbot/utils/album-download';
import { ConfirmModal } from '/@/shared/components/modal/modal';
import { Text } from '/@/shared/components/text/text';

/**
 * B-650 (contract C-8): the one confirmation before "Download it anyway", from a flagged picker
 * row or from the failure card. It says what B1 does to the files, and that the album's own
 * tracks may still count as missing. Nothing is asked of lb-bot until the yes.
 */
const DownloadAnywayConfirm = ({ onConfirm }: { onConfirm: () => void }) => (
    <ConfirmModal
        labels={{ cancel: DOWNLOAD_ANYWAY.cancel, confirm: DOWNLOAD_ANYWAY.confirm }}
        onConfirm={() => {
            closeAllModals();
            onConfirm();
        }}
    >
        <Text>{DOWNLOAD_ANYWAY.body}</Text>
    </ConfirmModal>
);

export const confirmDownloadAnyway = (onConfirm: () => void) =>
    openModal({
        children: <DownloadAnywayConfirm onConfirm={onConfirm} />,
        title: DOWNLOAD_ANYWAY.title,
    });
