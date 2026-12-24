/**
 * The keyboard's way to a message (F8, `focusMessage` in the shortcuts): to the newest message's
 * button, from there to the next one's, and back. Nothing here runs by itself: a message never takes the focus.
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

export const MESSAGE = '[data-toast]';
export const MESSAGE_BUTTON = '[data-toast-action]';

/** The message an element is in. The document and the window are in none, and have no `closest`. */
const messageOf = (target: unknown): unknown =>
    (target as null | Partial<Element>)?.closest?.(MESSAGE) ?? null;

/**
 * Whether a key was pressed inside a message. The message keeps its Escape for itself, and whoever
 * listens in the capture phase runs before it can: they ask this first.
 */
export const inMessage = (target: EventTarget | null): boolean => messageOf(target) !== null;

export const createMessageFocus = (page: () => Page) => {
    // Null: the focus did not come here by `next`. The page's body: nothing had it.
    let before: Focusable | null = null;

    return {
        /** Back to where the focus was before `next`; false when it came another way. */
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
        /** To the newest message's button; from inside a message to the one before it, and round. */
        next: (): void => {
            const doc = page();
            const from = doc.activeElement as Focusable;
            const here = messageOf(from);
            const buttons = Array.from(doc.querySelectorAll(MESSAGE_BUTTON));
            const at = here ? buttons.findIndex((button) => messageOf(button) === here) : -1;
            const button = buttons.at(at - (at === -1 ? 0 : 1));
            if (!button) return;
            // From one message to the next: the way back is still the page's.
            const way = here ? before : from;
            // Leaving the older message forgets the way (its blur), so it is kept after the move.
            button.focus();
            before = way;
        },
    };
};

export const messageFocus = createMessageFocus(() => document);
