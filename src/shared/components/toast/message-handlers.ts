import type { NotificationData } from '@mantine/notifications';

import type { createMessageFocus } from './message-focus';
import type { createCloseClock } from './toast-close';

/** The keys that work the message. Any other goes on to the shortcuts, F8 to the next message with it. */
const OWN_KEYS = [' ', 'Enter', 'Escape'];

/**
 * A message with the focus or the pointer on it waits (`createCloseClock`). Escape goes back to where
 * the focus was and leaves the message up.
 */
export const messageHandlers = (
    clock: ReturnType<typeof createCloseClock>,
    focus: Pick<ReturnType<typeof createMessageFocus>, 'back' | 'forget'>,
    activeElement: () => unknown,
    onClose?: () => void,
): Partial<NotificationData> => {
    let focused = false;
    return {
        onBlur: (event) => {
            if (event.currentTarget.contains(event.relatedTarget)) return;
            clock.release('focus');
            // Still the page's focus when it is the window that lost it.
            if (activeElement() === event.target) return;
            focused = false;
            focus.forget();
        },
        // The × as well; the message itself is no target.
        onClick: () => void focus.back(),
        onClose: () => {
            clock.stop();
            // Closed by its clock while the window was in the back: no blur of its own says so.
            if (focused) focus.forget();
            onClose?.();
        },
        onFocus: () => {
            focused = true;
            clock.hold('focus');
        },
        // Enter and Space press the button, not the page's own play keys.
        onKeyDown: (event) => {
            if (OWN_KEYS.includes(event.key)) event.stopPropagation();
            if (event.key === 'Escape') focus.back();
        },
        // Once it is on the page: a sixth message waits its turn.
        onOpen: () => clock.start(),
        onPointerEnter: () => clock.hold('pointer'),
        onPointerLeave: () => clock.release('pointer'),
    };
};
