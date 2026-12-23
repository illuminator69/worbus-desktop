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

/** Long enough to read the message and reach its button (Mantine's own four seconds are not). */
const ACTION_CLOSE_MS = 8000;

const showToast = ({ action, message, onClose, type, ...props }: NotificationProps) => {
    const id: string = notifications.show({
        ...(action ? { autoClose: ACTION_CLOSE_MS } : {}),
        ...props,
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
        message: action ? (
            <>
                {message}
                <Button
                    className={styles.action}
                    data-toast-action=""
                    onClick={() => {
                        hideNotification(id);
                        action.onClick();
                    }}
                    // Enter and Space press the button, not the page's own play keys.
                    onKeyDown={(event) => event.stopPropagation()}
                    size="compact-sm"
                    variant="default"
                >
                    {action.label}
                </Button>
            </>
        ) : (
            (message ?? '')
        ),
        onClose,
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
