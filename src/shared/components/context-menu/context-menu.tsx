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
import {
    submenuOpenAllowed,
    type SubmenuOpenCause,
} from '/@/shared/components/context-menu/submenu-open';
import { AppIcon, Icon } from '/@/shared/components/icon/icon';
import { ScrollArea } from '/@/shared/components/scroll-area/scroll-area';

interface ContextMenuContext {
    open: boolean;
    setOpen: Dispatch<SetStateAction<boolean>>;
}

export const ContextMenuContext = createContext<ContextMenuContext | null>(null);

interface ContentProps {
    bottomStickyContent?: ReactNode;
    children: ReactNode;
    onCloseAutoFocus?: (event: FocusEvent) => void;
    onEscapeKeyDown?: (event: KeyboardEvent) => void;
    onFocusOutside?: (event: FocusEvent) => void;
    onPointerDownOutside?: (event: PointerEvent) => void;
    stickyContent?: ReactNode;
}

interface ContextMenuProps {
    children: ReactNode;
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
}

interface TargetProps {
    children: ReactNode;
}

export function ContextMenu(props: ContextMenuProps) {
    const { children } = props;

    const [open, setOpen] = useState(false);
    const context = useMemo(() => ({ open, setOpen }), [open]);

    return (
        <RadixContextMenu.Root onOpenChange={setOpen}>
            <ContextMenuContext.Provider value={context}>{children}</ContextMenuContext.Provider>
        </RadixContextMenu.Root>
    );
}

function Content(props: ContentProps) {
    const { bottomStickyContent, children, stickyContent } = props;
    const { open } = useContext(ContextMenuContext) as ContextMenuContext;

    return (
        <AnimatePresence>
            {open && (
                <RadixContextMenu.Portal forceMount>
                    <RadixContextMenu.Content asChild className={styles.content}>
                        <motion.div
                            animate="show"
                            className={styles.content}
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

    return (
        <RadixContextMenu.Trigger asChild className={styles.target}>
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

function Submenu(props: SubmenuProps) {
    const { children, disabled, isCloseDisabled, open: isManuallyOpen } = props;
    const [open, setOpen] = useState(isManuallyOpen ?? false);
    const closeTimeoutRef = useRef<NodeJS.Timeout | null>(null);
    // What last pressed or keyed on this submenu's row; read by Radix's onOpenChange below.
    const causeRef = useRef<string | undefined>(undefined);
    const [openedBy, setOpenedBy] = useState<SubmenuOpenCause>('mouse');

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
        }),
        [disabled, isCloseDisabled, open, openedBy],
    );

    return (
        <RadixContextMenu.Sub
            onOpenChange={(next) => {
                if (!next) {
                    setOpen(false);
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
    const { cancelCloseTimeout, isCloseDisabled, open, openedBy, setCloseTimeout, setOpen } =
        useContext(SubmenuContext) as SubmenuContext;

    const handleMouseEnter = () => {
        cancelCloseTimeout();
        setOpen(true);
    };

    const handleMouseLeave = () => {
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
                        onMouseEnter={handleMouseEnter}
                        onMouseLeave={handleMouseLeave}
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
    const { cancelCloseTimeout, causeRef, disabled, setCloseTimeout, setOpen, setOpenedBy } =
        useContext(SubmenuContext) as SubmenuContext;
    const openTimeoutRef = useRef<NodeJS.Timeout | null>(null);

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

        const timeout = setTimeout(() => {
            setOpen(false);
        }, 150);
        setCloseTimeout(timeout);
    };

    // A touch or pen tap, or Enter/Space, on a row that acts by itself (Play, the radios, Add to
    // playlist) opens its submenu instead: the row's own select never runs, and its action is the
    // first item inside. The click is stopped before it reaches the inner Item.
    const handleClickCapture = (event: MouseEvent<HTMLElement>) => {
        const cause = causeRef.current;
        const byKeyboard = cause === 'key' && event.detail === 0;
        const byFinger = cause === 'touch' || cause === 'pen';
        if (disabled || (!byKeyboard && !byFinger)) return;
        event.stopPropagation();
        event.preventDefault();
        cancelCloseTimeout();
        setOpenedBy(byKeyboard ? 'key' : (cause as SubmenuOpenCause));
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
            onPointerDown={(event) => {
                causeRef.current = event.pointerType;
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
            onPointerMove={(event) => {
                if (event.pointerType === 'mouse') causeRef.current = 'mouse';
            }}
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
