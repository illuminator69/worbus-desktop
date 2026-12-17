import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './touch-queue-reorder.module.css';

import { getDraggedItems } from '/@/renderer/components/item-list/helpers/get-dragged-items';
import { ItemListStateActions } from '/@/renderer/components/item-list/helpers/item-list-state';
import {
    AUTO_SCROLL_SPEED_PX,
    autoScrollDirection,
    dropStillValid,
    type MeasuredRow,
    resolveDrop,
    rowIndexFromKey,
} from '/@/renderer/components/item-list/helpers/touch-reorder-math';
import {
    clearTouched,
    isFingerOrPen,
    useTouchedKey,
} from '/@/renderer/components/item-list/helpers/touched';
import { PlayerContext } from '/@/renderer/features/player/context/player-context';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { QueueSong } from '/@/shared/types/domain-types';

interface DragState {
    draggedIds: string[];
    items: QueueSong[];
    lastKey: null | string;
    pointerId: number;
    pointerY: number;
    target: null | { edge: 'bottom' | 'top'; key: string };
}

interface TouchQueueReorderProps {
    containerRef: React.RefObject<HTMLDivElement | null>;
    data: unknown[];
    /** The table's own row -> item lookup: null for the column header and the group header rows. */
    getRowItem: (rowIndex: number) => null | undefined | unknown;
    internalState: ItemListStateActions;
    playerContext: PlayerContext;
}

/**
 * Queue reorder by finger or pen (I-085 T3). HTML5 drag and drop does not start from a touch, so a row a finger
 * last went down on (`data-touched`) shows a handle at its trailing edge; a drag from the handle moves the
 * row (or the selection it belongs to) through the same player call the mouse drop makes. The row's own
 * area keeps scrolling the list. A mouse never sets `data-touched`, so a mouse list shows no handle.
 */
export const TouchQueueReorder = ({
    containerRef,
    data,
    getRowItem,
    internalState,
    playerContext,
}: TouchQueueReorderProps) => {
    const { t } = useTranslation();
    const touchedKey = useTouchedKey();
    const [place, setPlace] = useState<null | { left: number; top: number }>(null);
    const [isDragging, setIsDragging] = useState(false);

    const drag = useRef<DragState | null>(null);
    const dataRef = useRef(data);
    const onBlurRef = useRef<() => void>(() => {});
    // The function actually added to window, so the same one is removed whatever `finish` became since.
    const blurListener = useRef<(() => void) | null>(null);
    const removeBlur = useCallback(() => {
        if (blurListener.current) window.removeEventListener('blur', blurListener.current);
        blurListener.current = null;
    }, []);
    const internalStateRef = useRef(internalState);
    useEffect(() => {
        internalStateRef.current = internalState;
    }, [internalState]);
    useEffect(() => {
        dataRef.current = data;
    }, [data]);
    const scrollFrame = useRef<null | number>(null);
    const handleRef = useRef<HTMLDivElement | null>(null);

    const getRowItemRef = useRef(getRowItem);
    useEffect(() => {
        getRowItemRef.current = getRowItem;
    }, [getRowItem]);

    const itemAt = useCallback((key: string) => {
        const index = rowIndexFromKey(key);
        return index >= 0
            ? ((getRowItemRef.current(index) ?? undefined) as QueueSong | undefined)
            : undefined;
    }, []);

    const rowCells = useCallback(
        (key: string) => containerRef.current?.querySelectorAll(`[data-row-index="${key}"]`),
        [containerRef],
    );

    // Where the handle sits: at the touched row's top while it is mounted, and under the finger in a drag.
    useEffect(() => {
        const root = containerRef.current;
        if (!touchedKey || !root) {
            setPlace(null);
            return;
        }

        let frame = 0;
        const track = () => {
            frame = requestAnimationFrame(track);
            const state = drag.current;
            const rootRect = root.getBoundingClientRect();
            if (state) {
                setPlace((prev) => {
                    const top = state.pointerY - rootRect.top - 22;
                    return prev?.top === top ? prev : { left: prev?.left ?? 0, top };
                });
                return;
            }
            const cells = Array.from(root.querySelectorAll(`[data-row-index="${touchedKey}"]`));
            if (cells.length === 0) {
                setPlace((prev) => (prev ? null : prev));
                return;
            }
            // The handle sits at the end of the row's widest cell (the title's free space), so it covers no
            // control: not the favourite, the rating or the row's own play cell.
            const rects = cells.map((cell) => cell.getBoundingClientRect());
            const widest = rects.reduce((a, b) => (b.width > a.width ? b : a));
            const top = Math.round(widest.top - rootRect.top);
            const left = Math.round(Math.max(widest.right - rootRect.left - 44 - 4, 0));
            setPlace((prev) => (prev?.top === top && prev.left === left ? prev : { left, top }));
        };
        track();
        return () => cancelAnimationFrame(frame);
    }, [containerRef, touchedKey]);

    const measureRows = useCallback((): MeasuredRow[] => {
        const root = containerRef.current;
        if (!root) return [];
        const seen = new Map<string, MeasuredRow>();
        root.querySelectorAll('[data-row-index]').forEach((node) => {
            const key = node.getAttribute('data-row-index');
            if (!key || seen.has(key)) return;
            // Column and group header rows are not drop targets.
            if (!itemAt(key)) return;
            const rect = node.getBoundingClientRect();
            seen.set(key, { height: rect.height, key, top: rect.top });
        });
        return [...seen.values()].sort((a, b) => a.top - b.top);
    }, [containerRef, itemAt]);

    const showIndicator = useCallback(
        (state: DragState, next: DragState['target']) => {
            const send = (key: null | string, edge: 'bottom' | 'top' | null) => {
                const cell = key ? rowCells(key)?.[0] : null;
                cell?.dispatchEvent(
                    new CustomEvent('itl:row-drag-over', {
                        bubbles: true,
                        detail: { edge, rowKey: key },
                    }),
                );
            };
            if (state.lastKey && state.lastKey !== next?.key) send(state.lastKey, null);
            if (next) send(next.key, next.edge);
            state.lastKey = next?.key ?? null;
        },
        [rowCells],
    );

    const updateTarget = useCallback(() => {
        const state = drag.current;
        if (!state) return;
        const next = resolveDrop(measureRows(), state.pointerY);
        state.target = next;
        showIndicator(state, next);
    }, [measureRows, showIndicator]);

    const stopScroll = useCallback(() => {
        if (scrollFrame.current !== null) cancelAnimationFrame(scrollFrame.current);
        scrollFrame.current = null;
    }, []);

    const scrollElement = useCallback(
        // The sticky header is a grid too; the list that scrolls is the tallest one.
        () => {
            const grids = containerRef.current?.querySelectorAll<HTMLElement>('[role="grid"]');
            if (!grids || grids.length === 0) return null;
            return Array.from(grids).sort((a, b) => b.clientHeight - a.clientHeight)[0];
        },
        [containerRef],
    );

    const tickRef = useRef<() => void>(() => {});
    const tickScroll = useCallback(() => {
        const state = drag.current;
        const element = scrollElement();
        if (!state || !element) {
            scrollFrame.current = null;
            return;
        }
        const rect = element.getBoundingClientRect();
        const direction = autoScrollDirection(state.pointerY, rect.top, rect.bottom);
        if (direction === 0) {
            scrollFrame.current = null;
            return;
        }
        element.scrollBy({ top: direction * AUTO_SCROLL_SPEED_PX });
        updateTarget();
        scrollFrame.current = requestAnimationFrame(() => tickRef.current());
    }, [scrollElement, updateTarget]);
    useEffect(() => {
        tickRef.current = tickScroll;
    }, [tickScroll]);

    const finish = useCallback(
        (commit: boolean) => {
            const state = drag.current;
            if (!state) return;
            drag.current = null;
            stopScroll();
            showIndicator(state, null);
            internalState.setDragging([]);
            setIsDragging(false);
            removeBlur();

            if (!commit || !state.target) return;
            const targetItem = itemAt(state.target.key);
            if (!targetItem) return;
            const currentIds = dataRef.current.map((row) => (row as QueueSong)?._uniqueId);
            if (!dropStillValid(state.draggedIds, targetItem._uniqueId, currentIds)) return;

            playerContext.moveSelectedTo(state.items, state.target.edge, targetItem._uniqueId);
            clearTouched();
        },
        [internalState, itemAt, playerContext, removeBlur, showIndicator, stopScroll],
    );

    useEffect(() => {
        onBlurRef.current = () => finish(false);
    }, [finish]);

    // The reveal follows the song, not the row index: when the touched row now holds another song (the queue
    // was changed or replaced), the controls must not stay on it. The key is only this list's if its cell is here.
    const touchedSongId = useRef<null | string>(null);
    useEffect(() => {
        if (
            !touchedKey ||
            !containerRef.current?.querySelector(`[data-row-index="${touchedKey}"]`)
        ) {
            touchedSongId.current = null;
            return;
        }
        touchedSongId.current = itemAt(touchedKey)?._uniqueId ?? null;
        // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new touch records the song
    }, [touchedKey]);
    useEffect(() => {
        if (!touchedKey || drag.current || touchedSongId.current === null) return;
        if (itemAt(touchedKey)?._uniqueId !== touchedSongId.current) clearTouched();
    }, [data, itemAt, touchedKey]);

    // A queue replaced under the finger (a hub update, a new play) cancels the drag: the songs are gone.
    useEffect(() => {
        const state = drag.current;
        if (!state) return;
        const ids = new Set(data.map((row) => (row as QueueSong)?._uniqueId));
        if (!state.draggedIds.every((id) => ids.has(id))) finish(false);
    }, [data, finish]);

    // Unmounting mid-drag (a page change) leaves nothing behind: no listener, no scroll loop, no drag state.
    useEffect(
        () => () => {
            stopScroll();
            removeBlur();
            if (drag.current) {
                drag.current = null;
                internalStateRef.current.setDragging([]);
            }
        },
        [removeBlur, stopScroll],
    );

    const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
        if (!isFingerOrPen(event.pointerType) || !touchedKey || drag.current) return;
        const item = itemAt(touchedKey);
        if (!item) return;

        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);

        const items = getDraggedItems(item as never, internalState) as unknown as QueueSong[];
        drag.current = {
            draggedIds: items.map((row) => row._uniqueId),
            items,
            lastKey: null,
            pointerId: event.pointerId,
            pointerY: event.clientY,
            target: null,
        };
        internalState.setDragging(items as never);
        setIsDragging(true);
        removeBlur();
        blurListener.current = () => onBlurRef.current();
        window.addEventListener('blur', blurListener.current);
        updateTarget();
    };

    const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
        const state = drag.current;
        if (!state || event.pointerId !== state.pointerId) return;
        state.pointerY = event.clientY;
        updateTarget();
        if (scrollFrame.current === null) {
            scrollFrame.current = requestAnimationFrame(() => tickRef.current());
        }
    };

    if (!touchedKey || !place) return null;

    return (
        <div
            className={styles.handle}
            data-dragging={isDragging || undefined}
            data-touch-keep
            onLostPointerCapture={() => finish(false)}
            onPointerCancel={() => finish(false)}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={(event) => {
                if (drag.current && event.pointerId === drag.current.pointerId) finish(true);
            }}
            ref={handleRef}
            style={{ left: place.left, top: place.top }}
        >
            <ActionIcon
                aria-label={t('action.dragToReorder')}
                icon="dragVertical"
                iconProps={{ size: 'xl' }}
                size="md"
                tabIndex={-1}
                variant="subtle"
            />
        </div>
    );
};
