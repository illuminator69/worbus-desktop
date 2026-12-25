import styles from './update-modal.module.css';
import { useUpdateStore } from './update-store';
import { modalViewOf } from './update-view';

import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { closeModal, openModal } from '/@/shared/components/modal/modal';
import { Progress } from '/@/shared/components/progress/progress';
import { ScrollArea } from '/@/shared/components/scroll-area/scroll-area';
import { Stack } from '/@/shared/components/stack/stack';
import { Text } from '/@/shared/components/text/text';

// Update popups (I-086): the popup. One at a time: an offer that arrives while it is open changes
// what it shows (it reads the store), it never stacks a second one.

const MODAL_ID = 'update-popup';
let isOpen = false;
let hiddenVersion: null | string = null;

export const hiddenUpdateVersion = () => hiddenVersion;

const close = () => closeModal(MODAL_ID);

const UpdateModalBody = () => {
    const offer = useUpdateStore((s) => s.offer);
    const progress = useUpdateStore((s) => s.progress);
    if (!offer) return null;
    const view = modalViewOf(offer, progress);

    const onPrimary = () => {
        if (!view.primary) return;
        if (view.primary.action === 'download') {
            void window.api.updates.download();
        } else if (view.primary.action === 'open-page') {
            if (offer.pageUrl) window.open(offer.pageUrl, '_blank');
            close();
        } else {
            close();
        }
    };

    const onSecondary = () => {
        if (view.secondary === 'hide') hiddenVersion = offer.version;
        else void window.api.updates.later(offer.version);
        close();
    };

    const onSkip = () => {
        void window.api.updates.skip(offer.version);
        useUpdateStore.getState().setOffer(null);
        close();
    };

    return (
        <Stack gap="md">
            <Text isMuted>{view.line}</Text>
            {offer.notes && (
                <ScrollArea className={styles.notes}>
                    <Text className={styles.notesText}>{offer.notes}</Text>
                </ScrollArea>
            )}
            {view.progressPercent !== null && (
                <Stack gap="xs">
                    <Progress aria-label="Download progress" value={view.progressPercent} />
                    <Text isMuted size="sm">{`Downloading… ${view.progressPercent}%`}</Text>
                </Stack>
            )}
            {view.message && <Text>{view.message}</Text>}
            <Group justify="space-between">
                {view.showSkip ? (
                    <Button onClick={onSkip} variant="subtle">
                        Skip this version
                    </Button>
                ) : (
                    <span />
                )}
                <Group gap="sm">
                    {view.secondary && (
                        <Button onClick={onSecondary} variant="default">
                            {view.secondary === 'hide' ? 'Hide' : 'Later'}
                        </Button>
                    )}
                    {view.primary && (
                        <Button onClick={onPrimary} variant="filled">
                            {view.primary.label}
                        </Button>
                    )}
                </Group>
            </Group>
        </Stack>
    );
};

const UpdateModalTitle = () => {
    const offer = useUpdateStore((s) => s.offer);
    return <>{offer ? `Worbus ${offer.version} is available` : ''}</>;
};

export const openUpdateModal = () => {
    if (isOpen || !useUpdateStore.getState().offer) return;
    isOpen = true;
    hiddenVersion = null;
    openModal({
        children: <UpdateModalBody />,
        modalId: MODAL_ID,
        onClose: () => {
            isOpen = false;
            // The X and Escape count as Later; after Skip the offer is already gone, and during a
            // download the session keeps showing it (Hide).
            const { offer, progress } = useUpdateStore.getState();
            if (offer && progress.kind === 'idle') void window.api.updates.later(offer.version);
        },
        size: 'md',
        title: <UpdateModalTitle />,
    });
};
