/**
 * The server is connected and its library tools are not answering: ask until they do.
 *
 * The server looks at its tools once a minute and tells every app when they come back, so a page could
 * say they are away for most of a minute after they were not. A `/lb/status` read while they are down
 * always goes through to them, moves the server's own verdict and sends that same `lb` frame, so the
 * answer here is not read: the frame is (PROTOCOL §15.3).
 *
 * Pure, for `tools-watch.harness.ts`; `use-tools-watch.ts` runs it.
 */
export const TOOLS_ASK_MS = 5000;

export const toolsAsked = (hub: {
    connected: boolean;
    /** The server's last word; one that names no route has no tools to wait for. */
    lbStatus: null | { available: boolean; routes: string[] };
    /** Anyone else is refused before the tools are asked, and told they are too old for them. */
    primary: boolean;
}): boolean =>
    hub.connected &&
    hub.primary &&
    hub.lbStatus?.available === false &&
    hub.lbStatus.routes.length > 0;

/** Asks every `TOOLS_ASK_MS` while `shown()`, one read at a time. `look` asks now. */
export const watchTools = (deps: { ask: () => Promise<unknown>; shown: () => boolean }) => {
    let asking = false;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const wait = () => {
        clearTimeout(timer);
        if (!stopped) timer = setTimeout(look, TOOLS_ASK_MS);
    };
    const look = () => {
        if (asking || stopped) return;
        if (!deps.shown()) {
            wait();
            return;
        }
        asking = true;
        clearTimeout(timer);
        void deps
            .ask()
            .catch(() => undefined)
            .finally(() => {
                asking = false;
                wait();
            });
    };
    wait();

    return {
        look,
        stop: () => {
            stopped = true;
            clearTimeout(timer);
        },
    };
};
