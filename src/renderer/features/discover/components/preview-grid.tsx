import {
    Children,
    type CSSProperties,
    type ReactNode,
    useLayoutEffect,
    useRef,
    useState,
} from 'react';

import styles from './preview-grid.module.css';

const GAP = 16;

/**
 * A hub preview: one row of whole tiles, never a clipped one and never arrows. It draws
 * `min(max, the number of tiles of at least `minTile` px that fit the row's width)`, re-counted when
 * the window is resized.
 */
export const PreviewGrid = ({
    children,
    max,
    minTile = 150,
}: {
    children: ReactNode;
    max: number;
    minTile?: number;
}) => {
    const ref = useRef<HTMLDivElement>(null);
    const [fit, setFit] = useState(max);

    useLayoutEffect(() => {
        const node = ref.current;
        if (!node) return undefined;
        const measure = () =>
            setFit(Math.max(1, Math.floor((node.clientWidth + GAP) / (minTile + GAP))));
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(node);
        return () => observer.disconnect();
    }, [minTile]);

    const shown = Math.min(max, fit);
    return (
        <div
            className={styles.grid}
            ref={ref}
            style={{ '--preview-columns': shown } as CSSProperties}
        >
            {Children.toArray(children).slice(0, shown)}
        </div>
    );
};
