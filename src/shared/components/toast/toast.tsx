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

/**
 * A message with the focus or the pointer on it waits (`createCloseClock`). Escape goes back to where the
 * focus was and leaves the message up.
 */
const closing = (
    clock: ReturnType<typeof createCloseClock>,
    onClose?: () => void,
): Partial<NotificationData> => ({
    // Never Mantine's own clock.
    autoClose: false,
    onBlur: (event) => {
        if (event.currentTarget.contains(event.relatedTarget)) return;
        clock.release('focus');
        // Still the page's focus when it is the window that lost it.
        if (document.activeElement !== event.target) messageFocus.forget();
    },
    // The × as well; the message itself is no target.
    onClick: () => void messageFocus.back(),
    onClose: () => {
        clock.stop();
        onClose?.();
    },
    onFocus: () => clock.hold('focus'),
    // Enter and Space press the button, not the page's own play keys.
    onKeyDown: (event) => {
        event.stopPropagation();
        if (event.key === 'Escape') messageFocus.back();
    },
    // Once it is on the page: a sixth message waits its turn.
    onOpen: () => clock.start(),
    onPointerEnter: () => clock.hold('pointer'),
    onPointerLeave: () => clock.release('pointer'),
});

const showToast = ({ action, autoClose, message, onClose, type, ...props }: NotificationProps) => {
    const clock = createCloseClock(closeAfter(autoClose, !!action), () => hideNotification(id));
    const id: string = notifications.show({
        ...props,
        ...closing(clock, onClose),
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
        closeButtonProps: { 'aria-label': 'Close' },
        message: action ? (
            <>
                {message}
                <Button
                    className={styles.action}
                    data-toast-action=""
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
