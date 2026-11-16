/**
 * Clips (stage B, Ruling 5): "the main player has actually stopped making sound". A pause flips the
 * player store at once, and the web and mpv engines then fade out over 300 ms before their local
 * status turns PAUSED (spike D0: the clip sounded ~35 ms after the tap, over the fade). Each engine
 * calls `noteEnginePaused()` where it records the stopped position; a clip waits for it, or for its
 * cap (the DLNA, jukebox and radio players never call it).
 */

const waiting = new Set<() => void>();

/** An engine's local status went from playing to paused. */
export const noteEnginePaused = (): void => {
    for (const resolve of [...waiting]) resolve();
};

/** Resolves on the next `noteEnginePaused()` or after `capMs`, whichever is first. Start it before
 *  asking for the pause. */
export const whenEnginePaused = (capMs: number): Promise<void> =>
    new Promise((resolve) => {
        const done = () => {
            clearTimeout(timer);
            waiting.delete(done);
            resolve();
        };
        const timer = setTimeout(done, capMs);
        waiting.add(done);
    });
