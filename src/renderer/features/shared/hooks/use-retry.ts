import { useCallback, useEffect, useRef, useState } from 'react';

/** How long a retry is shown as one, at least: an answer that fails again at once must still be seen to have been asked. */
export const RETRY_MIN_MS = 600;

/**
 * A Retry button's press, made visible. react-query keeps a failed query "failed" while it refetches,
 * and a fail-soft reader answers `null` again without ever loading, so a retry that fails the same way
 * changed nothing on screen. `retrying` is true from the press until the refetch settles, and for at
 * least {@link RETRY_MIN_MS}: the caller draws its loading state for that time.
 */
export const useRetry = (
    refetch: () => Promise<unknown>,
): { retry: () => void; retrying: boolean } => {
    const [retrying, setRetrying] = useState(false);
    const timer = useRef<number | undefined>(undefined);
    useEffect(() => () => window.clearTimeout(timer.current), []);

    const retry = useCallback(() => {
        const started = Date.now();
        window.clearTimeout(timer.current);
        setRetrying(true);
        void refetch()
            .catch(() => undefined)
            .then(() => {
                timer.current = window.setTimeout(
                    () => setRetrying(false),
                    Math.max(0, RETRY_MIN_MS - (Date.now() - started)),
                );
            });
    }, [refetch]);

    return { retry, retrying };
};
