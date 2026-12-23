/** Long enough to read the message and reach its button (Mantine's own four seconds are not). */
export const ACTION_CLOSE_MS = 8000;

/**
 * When a message closes by itself: the caller's own time, else eight seconds for one with a button,
 * else nothing said (Mantine's default). No key at all then: Mantine reads `autoClose: undefined` as
 * its default too, and a caller's `undefined` must not do that to a message with a button.
 */
export const closeAfter = (
    autoClose: boolean | number | undefined,
    hasAction: boolean,
): { autoClose?: boolean | number } => {
    const ms = autoClose ?? (hasAction ? ACTION_CLOSE_MS : undefined);
    return ms === undefined ? {} : { autoClose: ms };
};
