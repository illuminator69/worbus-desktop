import type { Dispatch, SetStateAction } from 'react';

import * as RadixContextMenu from '@radix-ui/react-context-menu';
import clsx from 'clsx';
import { AnimatePresence, motion } from 'motion/react';
import {
    createContext,
    Fragment,
    type MouseEvent,
    type MutableRefObject,
    type ReactNode,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from 'react';

import styles from './context-menu.module.css';

import { animationVariants } from '/@/shared/components/animations/animation-variants';
import { type MenuInput, menuInputForOpening } from '/@/shared/components/context-menu/menu-input';
import {
    clickOpensSubmenu,
    SUBMENU_REST_MS,
    SUBMENU_REST_SLOP_PX,
    submenuCloseAllowed,
    submenuOpenAllowed,
    type SubmenuOpenCause,
} from '/@/shared/components/context-menu/submenu-open';
import { AppIcon, Icon } from '/@/shared/components/icon/icon';
import { ScrollArea } from '/@/shared/components/scroll-area/scroll-area';

interface ContextMenuContext {
    input: MenuInput;
    open: boolean;
    /** The input the opener handed this menu (ContextMenuController), if any. */
    providedInput?: MenuInput;
    setInput: Dispatch<SetStateAction<MenuInput>>;
    setOpen: Dispatch<SetStateAction<boolean>>;
}

export const ContextMenuContext = createContext<ContextMenuContext | null>(null);

interface ContentProps {
    bottomStickyContent?: ReactNode;
    children: ReactNode;
    onCloseAutoFocus?: (event: Event) => void;
    onEscapeKeyDown?: (event: KeyboardEvent) => void;
    onFocusOutside?: (event: FocusEvent) => void;
    onPointerDownOutside?: (event: PointerEvent) => void;
    stickyContent?: ReactNode;
}

interface ContextMenuProps {
    children: ReactNode;
    /** What opened the menu, when the opener knows it (ContextMenuController does). */
    input?: MenuInput;
}

interface DividerProps {}

interface ItemProps {
    children: ReactNode;
    className?: string;
    disabled?: boolean;
    isSelected?: boolean;
    leftIcon?: keyof typeof AppIcon;
    onSelect?: (event: Event) => void;
    rightIcon?: keyof typeof AppIcon;
}

interface LabelProps extends React.ComponentPropsWithoutRef<'div'> {
    children: ReactNode;
}

interface SubmenuContext {
    cancelCloseTimeout: () => void;
    causeRef: MutableRefObject<string | undefined>;
    disabled?: boolean;
    isCloseDisabled?: boolean;
    open: boolean;
    openedBy: SubmenuOpenCause;
    setCloseTimeout: (timeout: NodeJS.Timeout) => void;
    setOpen: Dispatch<SetStateAction<boolean>>;
    setOpenedBy: Dispatch<SetStateAction<SubmenuOpenCause>>;
    /** The submenu's own row: a press or focus inside it is not "outside" the submenu. */
    triggerRef: MutableRefObject<HTMLDivElement | null>;
}

interface TargetProps {
    children: ReactNode;
}

export function ContextMenu(props: ContextMenuProps) {
    const { children, input: inputProp } = props;

    const [open, setOpen] = useState(false);
    const [input, setInput] = useState<MenuInput>(inputProp ?? 'mouse');

    useEffect(() => {
        if (inputProp) setInput(inputProp);
    }, [inputProp]);

    const context = useMemo(
        () => ({
            input,
            open,
            providedInput: inputProp,
            setInput,
            setOpen,
        }),
        [input, inputProp, open],
    );

    return (
        <RadixContextMenu.Root onOpenChange={setOpen}>
            <ContextMenuContext.Provider value={context}>{children}</ContextMenuContext.Provider>
        </RadixContextMenu.Root>
    );
}

function Content(props: ContentProps) {
    const { bottomStickyContent, children, onCloseAutoFocus, stickyContent } = props;
    const { input, open } = useContext(ContextMenuContext) as ContextMenuContext;
    const isTouch = input === 'touch';

    return (
        <AnimatePresence>
            {open && (
                <RadixContextMenu.Portal forceMount>
                    <RadixContextMenu.Content
                        asChild
                        className={styles.content}
                        // An item that moves focus itself (a box opened in the page) prevents Radix's
                        // return of it to whatever had it before the menu.
                        onCloseAutoFocus={onCloseAutoFocus}
                        // A finger resting on a row fires the browser's contextmenu when it lifts (Windows):
                        // inside an open menu it means nothing (in the dev app it would pop "Inspect element").
                        onContextMenu={(event) => event.preventDefault()}
                    >
                        <motion.div
                            animate="show"
                            className={styles.content}
                            data-input={isTouch ? 'touch' : undefined}
                            exit="hidden"
                            initial="hidden"
                            variants={animationVariants.fadeIn}
                        >
                            {stickyContent}
                            <ScrollArea className={styles.maxHeight}>{children}</ScrollArea>
                            {bottomStickyContent}
                        </motion.div>
                    </RadixContextMenu.Content>
                </RadixContextMenu.Portal>
            )}
        </AnimatePresence>
    );
}

function Divider(props: DividerProps) {
    return <RadixContextMenu.Separator {...props} className={styles.divider} />;
}

function Item(props: ItemProps) {
    const { children, className, disabled, isSelected, leftIcon, onSelect, rightIcon } = props;

    return (
        <RadixContextMenu.Item
            className={clsx(styles.item, className, {
                [styles.disabled]: disabled,
                [styles.selected]: isSelected,
                [styles['has-left-icon']]: !!leftIcon,
                [styles['has-right-icon']]: !!rightIcon,
            })}
            disabled={disabled}
            // A non-primary release must never activate an item. Radix's own
            // `MenuItem.onPointerUp` calls `currentTarget.click()` whenever the
            // item never saw the matching `pointerdown` — that is what makes
            // press-drag-release pick the item you let go over — but it does not
            // look at `event.button`. On Linux, Chromium fires `contextmenu` on
            // mouse*down*, so this menu opens with the right button still held
            // and its release lands on whatever item is under the cursor, which
            // Radix then treats as a selection. The user's own click selects it
            // a second time, which is how one "Add next" added the song twice
            // (and one "Remove from queue" ran twice). Radix's `composeEventHandlers`
            // skips its own handler once ours has called `preventDefault`, so this
            // disarms only the synthetic click and leaves the left-button
            // press-drag-release gesture intact.
            onPointerUp={(event) => {
                if (event.button !== 0) {
                    event.preventDefault();
                }
            }}
            onSelect={onSelect}
        >
            {leftIcon && <Icon className={styles.leftIcon} icon={leftIcon} />}
            {children}
            {rightIcon && <Icon className={styles.rightIcon} icon={rightIcon} />}
        </RadixContextMenu.Item>
    );
}

function Label(props: LabelProps) {
    const { children, className, ...htmlProps } = props;

    return (
        <RadixContextMenu.Label className={clsx(styles.label, className)} {...htmlProps}>
            {children}
        </RadixContextMenu.Label>
    );
}

function Target(props: TargetProps) {
    const { children } = props;
    const { providedInput, setInput } = useContext(ContextMenuContext) as ContextMenuContext;

    return (
        <RadixContextMenu.Trigger
            asChild
            className={styles.target}
            onContextMenu={(event) => {
                // A menu opened straight from its trigger reads the input off the event. One opened by
                // ContextMenuController gets it as a prop, and its re-sent MouseEvent has no pointerType.
                // Decided per opening: a keyboard-made event has none and is a mouse menu (never the last one's).
                setInput(
                    menuInputForOpening(
                        (event.nativeEvent as { pointerType?: string }).pointerType,
                        providedInput,
                    ),
                );
            }}
        >
            {children}
        </RadixContextMenu.Trigger>
    );
}

const SubmenuContext = createContext<null | SubmenuContext>(null);

interface SubmenuContentProps {
    children: ReactNode;
    /** Shown first, only when a finger or the keyboard opened the submenu (the row's own action). */
    leadingItemForFinger?: ReactNode;
    stickyContent?: ReactNode;
}

interface SubmenuProps {
    children: ReactNode;
    disabled?: boolean;
    isCloseDisabled?: boolean;
    open?: boolean;
}

interface SubmenuTargetProps {
    children: ReactNode;
}

/**
 * A submenu opens beside its menu for every input. The mouse is served exactly as before: its own 150 ms
 * hover timers open and close it, and Radix's open and close requests are ignored for it. A finger or a pen
 * opens it with a tap or by resting on the row (`SUBMENU_REST_MS`), the keyboard with ArrowRight, Enter or
 * Space; a submenu opened that way also closes the Radix way (a press outside it, focus leaving it).
 */
function Submenu(props: SubmenuProps) {
    const { children, disabled, isCloseDisabled, open: isManuallyOpen } = props;
    const [open, setOpen] = useState(isManuallyOpen ?? false);
    const closeTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    // What last pressed or keyed on this submenu's row; read by Radix's onOpenChange below.
    const causeRef = useRef<string | undefined>(undefined);
    const [openedBy, setOpenedBy] = useState<SubmenuOpenCause>('mouse');
    const triggerRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        return () => {
            if (closeTimeoutRef.current) {
                clearTimeout(closeTimeoutRef.current);
            }
        };
    }, []);

    const cancelCloseTimeout = () => {
        if (closeTimeoutRef.current) {
            clearTimeout(closeTimeoutRef.current);
            closeTimeoutRef.current = null;
        }
    };

    const setCloseTimeout = (timeout: NodeJS.Timeout) => {
        closeTimeoutRef.current = timeout;
    };

    const context = useMemo(
        () => ({
            cancelCloseTimeout,
            causeRef,
            disabled,
            isCloseDisabled,
            open,
            openedBy,
            setCloseTimeout,
            setOpen,
            setOpenedBy,
            triggerRef,
        }),
        [disabled, isCloseDisabled, open, openedBy],
    );

    return (
        <RadixContextMenu.Sub
            onOpenChange={(next) => {
                if (!next) {
                    // On a mouse-opened submenu Radix asks to close whenever focus moves to the row's inner
                    // item, which the pointer does on every move: only the hover timers close it.
                    if (submenuCloseAllowed(openedBy)) setOpen(false);
                    return;
                }
                if (submenuOpenAllowed(causeRef.current)) {
                    cancelCloseTimeout();
                    setOpenedBy(causeRef.current as SubmenuOpenCause);
                    setOpen(true);
                }
            }}
            open={open}
        >
            <SubmenuContext.Provider value={context}>{children}</SubmenuContext.Provider>
        </RadixContextMenu.Sub>
    );
}

function SubmenuContent(props: SubmenuContentProps) {
    const { children, leadingItemForFinger, stickyContent } = props;
    const {
        cancelCloseTimeout,
        isCloseDisabled,
        open,
        openedBy,
        setCloseTimeout,
        setOpen,
        triggerRef,
    } = useContext(SubmenuContext) as SubmenuContext;

    // The row holds a second item (Play inside the Play row). A press on the row moves focus onto that item,
    // which Radix would read as focus leaving the submenu and close it straight after a finger opened it.
    const isOnOwnRow = (event: { target: EventTarget | null }) =>
        event.target instanceof Node && !!triggerRef.current?.contains(event.target);
    const { input } = useContext(ContextMenuContext) as ContextMenuContext;

    const handleMouseEnter = () => {
        cancelCloseTimeout();
        setOpen(true);
    };

    const handleMouseLeave = () => {
        // A submenu a finger, a pen or the keyboard opened is not closed by the mouse leaving: after a tap
        // the browser sends mouse events of its own, and their leave would shut the submenu just opened.
        if (submenuCloseAllowed(openedBy)) return;
        if (isCloseDisabled) {
            const timeout = setTimeout(() => {
                setOpen(false);
            }, 150);
            setCloseTimeout(timeout);
        } else {
            setOpen(false);
        }
    };

    return (
        <Fragment>
            {open && (
                <RadixContextMenu.Portal forceMount>
                    <RadixContextMenu.SubContent
                        className={styles.content}
                        data-input={input === 'touch' ? 'touch' : undefined}
                        onContextMenu={(event) => event.preventDefault()}
                        onFocusOutside={(event) => {
                            if (isOnOwnRow(event)) event.preventDefault();
                        }}
                        onMouseEnter={handleMouseEnter}
                        onMouseLeave={handleMouseLeave}
                        onPointerDownOutside={(event) => {
                            if (isOnOwnRow(event)) event.preventDefault();
                        }}
                    >
                        <motion.div
                            animate="show"
                            className={styles.innerContent}
                            initial="hidden"
                            variants={animationVariants.fadeIn}
                        >
                            {stickyContent}
                            <ScrollArea className={styles.maxHeight}>
                                {openedBy !== 'mouse' && leadingItemForFinger}
                                {children}
                            </ScrollArea>
                        </motion.div>
                    </RadixContextMenu.SubContent>
                </RadixContextMenu.Portal>
            )}
        </Fragment>
    );
}

function SubmenuTarget(props: SubmenuTargetProps) {
    const { children } = props;
    const {
        cancelCloseTimeout,
        causeRef,
        disabled,
        openedBy,
        setCloseTimeout,
        setOpen,
        setOpenedBy,
        triggerRef,
    } = useContext(SubmenuContext) as SubmenuContext;
    const openTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    // A finger or a pen resting on the row opens the submenu, as a resting mouse does.
    const restRef = useRef<null | { id: number; timer: NodeJS.Timeout; x: number; y: number }>(
        null,
    );

    const endRest = () => {
        if (restRef.current) clearTimeout(restRef.current.timer);
        restRef.current = null;
    };

    useEffect(() => endRest, []);

    useEffect(() => {
        return () => {
            if (openTimeoutRef.current) {
                clearTimeout(openTimeoutRef.current);
            }
        };
    }, []);

    const handleMouseEnter = () => {
        if (disabled) return;
        // The mouse events a browser sends after a touch or pen tap are not a hover.
        if (causeRef.current === 'touch' || causeRef.current === 'pen') return;

        cancelCloseTimeout();

        if (openTimeoutRef.current) {
            clearTimeout(openTimeoutRef.current);
        }

        openTimeoutRef.current = setTimeout(() => {
            setOpenedBy('mouse');
            setOpen(true);
            openTimeoutRef.current = null;
        }, 150);
    };

    const handleMouseLeave = () => {
        if (openTimeoutRef.current) {
            clearTimeout(openTimeoutRef.current);
            openTimeoutRef.current = null;
        }
        if (submenuCloseAllowed(openedBy)) return;

        const timeout = setTimeout(() => {
            setOpen(false);
        }, 150);
        setCloseTimeout(timeout);
    };

    // A touch or pen tap on a row that acts by itself (Play, the radios, Add to
    // playlist) opens its submenu instead: the row's own select never runs, and its action is the
    // first item inside. The click is stopped before it reaches the inner Item.
    const handleClickCapture = (event: MouseEvent<HTMLElement>) => {
        const cause = causeRef.current;
        if (disabled || !clickOpensSubmenu(cause)) return;
        event.stopPropagation();
        event.preventDefault();
        cancelCloseTimeout();
        setOpenedBy(cause as SubmenuOpenCause);
        setOpen(true);
    };

    return (
        <RadixContextMenu.SubTrigger
            className={clsx({ [styles.disabled]: disabled })}
            disabled={disabled}
            onClickCapture={handleClickCapture}
            onKeyDown={(event) => {
                if (event.key === 'ArrowRight' || event.key === 'Enter' || event.key === ' ') {
                    causeRef.current = 'key';
                }
            }}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
            onPointerCancel={endRest}
            onPointerDown={(event) => {
                causeRef.current = event.pointerType;
                endRest();
                if (disabled || !clickOpensSubmenu(event.pointerType)) return;
                const cause = event.pointerType as SubmenuOpenCause;
                restRef.current = {
                    id: event.pointerId,
                    timer: setTimeout(() => {
                        restRef.current = null;
                        cancelCloseTimeout();
                        setOpenedBy(cause);
                        setOpen(true);
                    }, SUBMENU_REST_MS),
                    x: event.clientX,
                    y: event.clientY,
                };
            }}
            onPointerEnter={(event) => {
                // A mouse, or a pen hovering above the screen, is a hover; a finger or a pen's tap is not.
                if (
                    event.pointerType === 'mouse' ||
                    (event.pointerType === 'pen' && !event.buttons)
                ) {
                    causeRef.current = 'mouse';
                }
            }}
            onPointerLeave={endRest}
            onPointerMove={(event) => {
                if (event.pointerType === 'mouse') causeRef.current = 'mouse';
                const rest = restRef.current;
                if (
                    rest &&
                    rest.id === event.pointerId &&
                    Math.hypot(event.clientX - rest.x, event.clientY - rest.y) >
                        SUBMENU_REST_SLOP_PX
                ) {
                    endRest();
                }
            }}
            onPointerUp={endRest}
            ref={triggerRef}
        >
            {children}
        </RadixContextMenu.SubTrigger>
    );
}

ContextMenu.Target = Target;
ContextMenu.Content = Content;
ContextMenu.Item = Item;
ContextMenu.Label = Label;
ContextMenu.Group = RadixContextMenu.Group;
ContextMenu.Submenu = Submenu;
ContextMenu.SubmenuTarget = SubmenuTarget;
ContextMenu.SubmenuContent = SubmenuContent;
ContextMenu.Divider = Divider;
ContextMenu.Arrow = RadixContextMenu.Arrow;
