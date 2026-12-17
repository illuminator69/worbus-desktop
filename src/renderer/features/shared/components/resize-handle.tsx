import clsx from 'clsx';
import { forwardRef, HTMLAttributes, useCallback, useImperativeHandle, useRef } from 'react';

import styles from './resize-handle.module.css';

import { useTouchResizeEdge } from '/@/renderer/hooks/use-touch-resize-edge';

interface ResizeHandleProps extends HTMLAttributes<HTMLDivElement> {
    isResizing: boolean;
    placement: 'bottom' | 'left' | 'right' | 'top';
}

export const ResizeHandle = forwardRef<HTMLDivElement, ResizeHandleProps>(
    ({ isResizing, placement, ...props }: ResizeHandleProps, ref) => {
        const innerRef = useRef<HTMLDivElement>(null);
        useImperativeHandle(ref, () => innerRef.current as HTMLDivElement);

        // A finger or a pen grabs the edge from 12 px away and runs this handle's own mouse-down.
        const { onMouseDown } = props;
        const startFromTouch = useCallback(
            (event: React.MouseEvent<HTMLDivElement>) => onMouseDown?.(event),
            [onMouseDown],
        );
        useTouchResizeEdge(
            innerRef,
            placement === 'top' || placement === 'bottom' ? 'y' : 'x',
            startFromTouch,
        );

        return (
            <div
                className={clsx({
                    [styles.handle]: true,
                    [styles.resizing]: isResizing,
                    [styles[`handle-${placement}`]]: true,
                })}
                ref={innerRef}
                {...props}
            />
        );
    },
);
