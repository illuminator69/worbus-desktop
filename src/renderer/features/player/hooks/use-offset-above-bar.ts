import { RefObject, useLayoutEffect, useState } from 'react';

import { offsetAbove } from '/@/renderer/features/player/utils/above-bar';

/**
 * How far above its button a panel of the player opens, so that it stands on the bar and not over
 * Play and the rest of the transport (walk, 2026-12-24).
 */
export const useOffsetAboveBar = (opened: boolean, button: RefObject<HTMLElement | null>) => {
    const [offset, setOffset] = useState(0);
    useLayoutEffect(() => {
        if (!opened || !button.current) return;
        setOffset(
            offsetAbove(
                button.current.getBoundingClientRect(),
                document.querySelector('#player-bar')?.getBoundingClientRect(),
            ),
        );
    }, [button, opened]);
    return offset;
};
