import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import styles from './touch-queue-reorder.module.css';

import { getDraggedItems } from '/@/renderer/components/item-list/helpers/get-dragged-items';
import { ItemListStateActions } from '/@/renderer/components/item-list/helpers/item-list-state';
import {
    AUTO_SCROLL_SPEED_PX,
    autoScrollDirection,
    contextMenuDuringDrag,
    dropStillValid,
    HOLD_TO_DRAG_MS,
    type MeasuredRow,
    movedPastSlop,
    resolveDrop,
    rowIndexFromKey,
} from '/@/renderer/components/item-list/helpers/touch-reorder-math';
import {
    clearTouched,
    isFingerOrPen,
    useTouchedKey,
} from '/@/renderer/components/item-list/helpers/touched';
import { PlayerContext } from '/@/renderer/features/player/context/player-context';
import { QueueSong } from '/@/shared/types/domain-types';

interface DragState {
    draggedIds: string[];
    items: QueueSong[];
    lastKey: null | string;
    /** The finger has moved since the row was picked up (a drop is meant; a long-press menu is not). */
    moved: boolean;
    pointerId: number;
    pointerY: number;
    startX: number;
    startY: number;
    target: null | { edge: 'bottom' | 'top'; key: string };
    /** The element the touch began on: its touchmove must be cancelled even if the list unmounts it. */
    touchTarget: EventTarget | null;
}

/** A row is up under a finger: other touch reactions on the row (the play popover on lift) stand back. */
let reordering = false;
export const isTouchReordering = () => reordering;

interface TouchQueueReorderProps {
    containerRef: React.RefObject<HTMLDivElement | null>;
    data: unknown[];
    /** The table's own row -> item lookup: null for the column header and the group header rows. */
    getRowItem: (rowIndex: number) => null | undefined | unknown;
    internalState: ItemListStateActions;
    playerContext: PlayerContext;
}

/**
 * Queue reorder by finger or pen (I-085 T3; owner's walk 2026-12-17: the row itself, no handle). HTML5 drag
 * and drop does not start from a touch, so a finger that rests on a row for `HOLD_TO_DRAG_MS` picks it up (or
 * the selection it belongs to); moving it shows the drop line and the drop goes through the same player call
 * the mouse drop makes. A finger that moves first scrolls the list as before, and one that rests and lifts
 * without moving gets the long-press menu. Once a row is up, the list's touchmove is cancelled so the browser
 * does not take the finger over for a scroll. A mouse never starts any of this: its HTML5 drag is unchanged.
 */
export const TouchQueueReorder = ({
    containerRef,
    data,
    getRowItem,
    internalState,
    playerContext,
}: TouchQueueReorderProps) => {
    const touchedKey = useTouchedKey();
    const [isDragging, setIsDragging] = useState(false);
    const ghostRef = useRef<HTMLDivElement | null>(null);
    const [ghostLabel, setGhostLabel] = useState('');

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
            reordering = false;
            state.touchTarget?.removeEventListener('touchmove', cancelTouchMove);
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

    const finishRef = useRef(finish);
    useEffect(() => {
        finishRef.current = finish;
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
                drag.current.touchTarget?.removeEventListener('touchmove', cancelTouchMove);
                drag.current = null;
                reordering = false;
                internalStateRef.current.setDragging([]);
            }
        },
        [removeBlur, stopScroll],
    );

    const pickUp = useCallback(
        (key: string, pointerId: number, x: number, y: number, touchTarget: EventTarget | null) => {
            const item = itemAt(key);
            if (!item || drag.current) return;
            const items = getDraggedItems(item as never, internalState) as unknown as QueueSong[];
            drag.current = {
                draggedIds: items.map((row) => row._uniqueId),
                items,
                lastKey: null,
                moved: false,
                pointerId,
                pointerY: y,
                startX: x,
                startY: y,
                target: null,
                touchTarget,
            };
            reordering = true;
            // The row's cell may be unmounted by the list while the finger is on it; its own listener still
            // receives the touch's moves, so the browser cannot take the finger over for a scroll.
            touchTarget?.addEventListener('touchmove', cancelTouchMove, { passive: false });
            window.getSelection()?.removeAllRanges();
            internalState.setDragging(items as never);
            setGhostLabel(
                items.length === 1
                    ? (items[0]?.name ?? '')
                    : `${items[0]?.name ?? ''} +${items.length - 1}`,
            );
            setIsDragging(true);
            removeBlur();
            blurListener.current = () => onBlurRef.current();
            window.addEventListener('blur', blurListener.current);
            moveGhost(ghostRef.current, x, y);
            updateTarget();
        },
        [internalState, itemAt, removeBlur, updateTarget],
    );
    const pickUpRef = useRef(pickUp);
    useEffect(() => {
        pickUpRef.current = pickUp;
    }, [pickUp]);

    // Rest a finger on a row to pick it up; move first to scroll. The listeners are the list's own (a pointer
    // down on one of its rows) and the window's (the finger's moves and lift, wherever the row went).
    useEffect(() => {
        const root = containerRef.current;
        if (!root) return;

        let hold: null | {
            pointerId: number;
            timer: ReturnType<typeof setTimeout>;
            x: number;
            y: number;
        } = null;
        let touchTarget: EventTarget | null = null;
        const endHold = () => {
            if (hold) clearTimeout(hold.timer);
            hold = null;
        };

        const onTouchStart = (event: TouchEvent) => {
            touchTarget = event.target;
        };
        const onPointerDown = (event: PointerEvent) => {
            if (!isFingerOrPen(event.pointerType) || !event.isPrimary || drag.current) return;
            const cell = (event.target as Element | null)?.closest?.('[data-row-index]');
            const key = cell && root.contains(cell) ? cell.getAttribute('data-row-index') : null;
            if (!key || !itemAt(key)) return;
            endHold();
            const { clientX: x, clientY: y, pointerId, pointerType } = event;
            touchTarget = null;
            hold = {
                pointerId,
                timer: setTimeout(() => {
                    hold = null;
                    // Read now: the browser sends pointerdown before the touch's touchstart.
                    pickUpRef.current(
                        key,
                        pointerId,
                        x,
                        y,
                        pointerType === 'touch' ? touchTarget : null,
                    );
                }, HOLD_TO_DRAG_MS),
                x,
                y,
            };
        };
        const onPointerMove = (event: PointerEvent) => {
            if (
                hold &&
                event.pointerId === hold.pointerId &&
                movedPastSlop(event.clientX - hold.x, event.clientY - hold.y)
            ) {
                endHold();
            }
            const state = drag.current;
            if (!state || event.pointerId !== state.pointerId) return;
            if (
                !state.moved &&
                movedPastSlop(event.clientX - state.startX, event.clientY - state.startY)
            ) {
                state.moved = true;
            }
            state.pointerY = event.clientY;
            moveGhost(ghostRef.current, event.clientX, event.clientY);
            updateTarget();
            if (scrollFrame.current === null) {
                scrollFrame.current = requestAnimationFrame(() => tickRef.current());
            }
        };
        const onPointerUp = (event: PointerEvent) => {
            if (hold?.pointerId === event.pointerId) endHold();
            const state = drag.current;
            // A row that was picked up and put back where it was is no reorder.
            if (state && event.pointerId === state.pointerId) finishRef.current(state.moved);
        };
        const onPointerCancel = (event: PointerEvent) => {
            if (hold?.pointerId === event.pointerId) endHold();
            if (drag.current && event.pointerId === drag.current.pointerId)
                finishRef.current(false);
        };
        const onContextMenu = (event: MouseEvent) => {
            const state = drag.current;
            if (!state) return;
            if (contextMenuDuringDrag(state.moved) === 'suppress') {
                event.preventDefault();
                event.stopPropagation();
            } else {
                finishRef.current(false);
            }
        };

        root.addEventListener('touchstart', onTouchStart, { capture: true, passive: true });
        // Not passive, and there before any touch begins, so the browser waits for it before scrolling.
        root.addEventListener('touchmove', cancelTouchMove, { passive: false });
        root.addEventListener('pointerdown', onPointerDown, { passive: true });
        root.addEventListener('contextmenu', onContextMenu, { capture: true });
        window.addEventListener('pointermove', onPointerMove, { passive: true });
        window.addEventListener('pointerup', onPointerUp);
        window.addEventListener('pointercancel', onPointerCancel);
        return () => {
            endHold();
            root.removeEventListener('touchstart', onTouchStart, { capture: true });
            root.removeEventListener('touchmove', cancelTouchMove);
            root.removeEventListener('pointerdown', onPointerDown);
            root.removeEventListener('contextmenu', onContextMenu, { capture: true });
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', onPointerUp);
            window.removeEventListener('pointercancel', onPointerCancel);
        };
    }, [containerRef, itemAt, updateTarget]);

    useLayoutEffect(() => {
        const state = drag.current;
        if (isDragging && state) moveGhost(ghostRef.current, state.startX, state.pointerY);
    }, [isDragging]);

    if (!isDragging) return null;

    // What is being carried, under the finger; the rows themselves dim as in the mouse's drag.
    return (
        <div aria-hidden className={styles.ghost} ref={ghostRef}>
            {ghostLabel}
        </div>
    );
};

/** While a row is up, the touch's moves are the drag's: the browser must not scroll with them. */
function cancelTouchMove(event: Event) {
    if (reordering && event.cancelable) event.preventDefault();
}

function moveGhost(element: HTMLDivElement | null, x: number, y: number) {
    if (element)
        element.style.transform = `translate(${Math.round(x + 12)}px, ${Math.round(y - 40)}px)`;
}
