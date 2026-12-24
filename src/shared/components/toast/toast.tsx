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
import { closeAfter } from '/@/shared/components/toast/toast-close';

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
 * A message with the focus in it (`message-focus.ts`) waits: it closes no sooner than its own time
 * after the focus left. Escape goes back to where the focus was and leaves the message up.
 */
const keepWhileFocused = (
    id: () => string,
    closes: { autoClose?: boolean | number },
): Pick<NotificationData, 'onBlur' | 'onClick' | 'onFocus' | 'onKeyDown'> => {
    const set = (autoClose?: boolean | number) =>
        // The message is what is shown already; the type asks for one.
        updateNotification({ autoClose, id: id() } as NotificationData);
    return {
        onBlur: (event) => {
            if (event.currentTarget.contains(event.relatedTarget)) return;
            set(closes.autoClose);
            // Still the page's focus when it is the window that lost it.
            if (document.activeElement !== event.target) messageFocus.forget();
        },
        // The × as well; the message itself is no target.
        onClick: () => void messageFocus.back(),
        onFocus: (event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) set(false);
        },
        // Enter and Space press the button, not the page's own play keys.
        onKeyDown: (event) => {
            event.stopPropagation();
            if (event.key === 'Escape') messageFocus.back();
        },
    };
};

const showToast = ({ action, autoClose, message, onClose, type, ...props }: NotificationProps) => {
    const closes = closeAfter(autoClose, !!action);
    const id: string = notifications.show({
        ...props,
        ...closes,
        ...keepWhileFocused(() => id, closes),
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
