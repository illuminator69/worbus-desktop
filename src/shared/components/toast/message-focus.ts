/**
 * The keyboard's way to a message (F8, `focusMessage` in the shortcuts): to the newest message's
 * button and back. Nothing here runs by itself: a message never takes the focus.
 */

interface Focusable {
    blur: () => void;
    focus: () => void;
    isConnected: boolean;
}

interface Page {
    activeElement: unknown;
    body: unknown;
    querySelectorAll: (selector: string) => ArrayLike<Focusable>;
}

export const MESSAGE_BUTTON = '[data-toast-action]';

export const createMessageFocus = (page: () => Page) => {
    // Null: the focus did not come here by `toNewest`. The page's body: nothing had it.
    let before: Focusable | null = null;

    return {
        /** Back to where the focus was before `toNewest`; false when it came another way. */
        back: (): boolean => {
            const target = before;
            before = null;
            if (!target) return false;
            const doc = page();
            // Nothing had it, or what did is gone with its page: the message lets go of it all the same.
            if (target === doc.body || !target.isConnected) {
                (doc.activeElement as Focusable | null)?.blur();
            } else target.focus();
            return true;
        },
        /** The focus left the message by itself: the way back is not wanted any more. */
        forget: (): void => {
            before = null;
        },
        /** To the newest message's button, when a message has one. */
        toNewest: (): void => {
            const doc = page();
            const from = doc.activeElement as Focusable;
            const buttons = Array.from(doc.querySelectorAll(MESSAGE_BUTTON));
            const newest = buttons.at(-1);
            if (!newest) return;
            // From one message to the next: the way back is still the page's.
            const way = buttons.includes(from) ? before : from;
            // Leaving the older message forgets the way (its blur), so it is kept after the move.
            newest.focus();
            before = way;
        },
    };
};

export const messageFocus = createMessageFocus(() => document);
