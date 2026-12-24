import type { NotificationData } from '@mantine/notifications';

import {
    cleanNotifications,
    cleanNotificationsQueue,
    hideNotification,
    notifications,
    updateNotification,
} from '@mantine/notifications';
import clsx from 'clsx';

import styles from './toast.module.css';

import { Button } from '/@/shared/components/button/button';
import { messageFocus } from '/@/shared/components/toast/message-focus';
import { messageHandlers } from '/@/shared/components/toast/message-handlers';
import { closeAfter, createCloseClock } from '/@/shared/components/toast/toast-close';

interface NotificationProps extends Omit<NotificationData, 'message' | 'onClick'> {
    /**
     * A button under the message, which opens what the message names. The message itself is never the
     * target: a press on × reaches its click too.
     */
    action?: { label: string; onClick: () => void };
    message?: string;
    onClose?: () => void;
    type?: 'error' | 'info' | 'success' | 'warning';
}

const getTitle = (type: NotificationProps['type']) => {
    if (type === 'success') return 'Success';
    if (type === 'warning') return 'Warning';
    if (type === 'error') return 'Error';
    return 'Info';
};

/** Mantine's dialogs listen before the message does, and leave a key from such an element alone. */
const KEEPS_ESCAPE = { 'data-mantine-stop-propagation': 'true' };

const showToast = ({ action, autoClose, message, onClose, type, ...props }: NotificationProps) => {
    const clock = createCloseClock(closeAfter(autoClose, !!action), () => hideNotification(id));
    const id: string = notifications.show({
        ...props,
        ...messageHandlers(clock, messageFocus, () => document.activeElement, onClose),
        // Never Mantine's own clock.
        autoClose: false,
        classNames: {
            body: styles.body,
            closeButton: styles.closeButton,
            description: styles.description,
            loader: styles.loader,
            root: clsx(styles.root, {
                [styles.error]: type === 'error',
                [styles.info]: type === 'info',
                [styles.success]: type === 'success',
                [styles.warning]: type === 'warning',
            }),
            title: styles.title,
        },
        closeButtonProps: { 'aria-label': 'Close', ...KEEPS_ESCAPE },
        'data-toast': '',
        message: action ? (
            <>
                {message}
                <Button
                    className={styles.action}
                    data-toast-action=""
                    {...KEEPS_ESCAPE}
                    onClick={() => {
                        // Before the action, which may open a page and take the focus there.
                        messageFocus.back();
                        hideNotification(id);
                        action.onClick();
                    }}
                    size="compact-sm"
                    variant="default"
                >
                    {action.label}
                </Button>
            </>
        ) : (
            (message ?? '')
        ),
        title: getTitle(type),
        withBorder: true,
        withCloseButton: true,
    });
    return id;
};

export const toast = {
    clean: cleanNotifications,
    cleanQueue: cleanNotificationsQueue,
    error: (props: NotificationProps) => showToast({ type: 'error', ...props }),
    hide: hideNotification,
    info: (props: NotificationProps) => showToast({ type: 'info', ...props }),
    show: showToast,
    success: (props: NotificationProps) => showToast({ type: 'success', ...props }),
    update: updateNotification,
    warn: (props: NotificationProps) => showToast({ type: 'warning', ...props }),
};
