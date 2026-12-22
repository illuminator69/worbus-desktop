import { RefObject, useEffect, useRef } from 'react';

import styles from './album-request-box.module.css';

import { DOWNLOAD_ANYWAY } from '/@/renderer/features/lbbot/utils/album-download';
import { HoldWhile } from '/@/renderer/features/motion/hold-while';
import { TuckedFold, useDrawnWhileFolding } from '/@/renderer/features/page-box/page-box';
import { Button } from '/@/shared/components/button/button';

/**
 * B-650 (contract C-8): the one question before "Download it anyway", where it was pressed: what
 * lb-bot will do with files named as other versions, and that the album's own tracks may still count
 * as missing, read before the button that does it. Nothing is asked of lb-bot until then. On a
 * flagged source card there is no Cancel: choosing another card is the way out.
 */
export const DownloadAnywayAsk = ({
    busy,
    onCancel,
    onConfirm,
}: {
    busy: boolean;
    onCancel?: () => void;
    onConfirm: () => void;
}) => (
    <div
        aria-label={DOWNLOAD_ANYWAY.title}
        className={styles.ask}
        data-anyway-ask=""
        onKeyDown={
            onCancel &&
            ((event) => {
                if (event.key !== 'Escape') return;
                event.stopPropagation();
                onCancel();
            })
        }
        role="group"
        tabIndex={-1}
    >
        <p className={styles.line}>{DOWNLOAD_ANYWAY.body}</p>
        <div className={styles.buttons}>
            <Button
                data-download="anyway"
                disabled={busy}
                loading={busy}
                onClick={onConfirm}
                size="compact-sm"
                variant="default"
            >
                {DOWNLOAD_ANYWAY.confirm}
            </Button>
            {onCancel && (
                <Button onClick={onCancel} size="compact-sm" variant="subtle">
                    {DOWNLOAD_ANYWAY.cancel}
                </Button>
            )}
        </div>
    </div>
);

export type AnywayAsk = null | { cancel: () => void; confirm: () => void };

/** The question folding in on a failed request, and away again with its words still in it. */
export const DownloadAnywayFold = ({
    ask,
    busy,
    gap = '0px',
}: {
    ask: AnywayAsk;
    busy: boolean;
    /** The gap of the column it is in, if any (`TuckedFold`). */
    gap?: string;
}) => {
    const drawn = useDrawnWhileFolding(!!ask);
    return (
        <TuckedFold gap={gap} name="download-anyway" open={!!ask} revealed={ask ? 'ask' : ''}>
            {drawn && (
                <HoldWhile hold={!ask}>
                    {ask && (
                        <DownloadAnywayAsk
                            busy={busy}
                            onCancel={ask.cancel}
                            onConfirm={ask.confirm}
                        />
                    )}
                </HoldWhile>
            )}
        </TuckedFold>
    );
};

/**
 * Focus goes with the swap: from the button to the question (never onto the button that confirms it)
 * and, cancelled, back. Not when the user has gone on to something else meanwhile.
 */
export const useAnywayFocus = (inside: RefObject<HTMLElement | null>, asking: boolean) => {
    const was = useRef(asking);
    useEffect(() => {
        const root = inside.current;
        if (was.current === asking || !root) return;
        was.current = asking;
        const focused = document.activeElement;
        if (focused !== document.body && !root.contains(focused)) return;
        root.querySelector<HTMLElement>(
            asking ? '[data-anyway-ask]' : '[data-request-button="downloadAnyway"]',
        )?.focus({ preventScroll: true });
    }, [asking, inside]);
};
