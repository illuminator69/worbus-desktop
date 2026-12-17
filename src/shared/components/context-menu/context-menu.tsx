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
    useId,
    useMemo,
    useRef,
    useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';

import styles from './context-menu.module.css';

import { animationVariants } from '/@/shared/components/animations/animation-variants';
import { type MenuInput, menuInputForOpening } from '/@/shared/components/context-menu/menu-input';
import {
    clickOpensSubmenu,
    submenuOpenAllowed,
    type SubmenuOpenCause,
} from '/@/shared/components/context-menu/submenu-open';
import { AppIcon, Icon } from '/@/shared/components/icon/icon';
import { ScrollArea } from '/@/shared/components/scroll-area/scroll-area';

interface ContextMenuContext {
    /** The submenu drilled into in place (touch-opened menus only), or null. */
    drill: null | string;
    input: MenuInput;
    open: boolean;
    /** The input the opener handed this menu (ContextMenuController), if any. */
    providedInput?: MenuInput;
    setDrill: Dispatch<SetStateAction<null | string>>;
    setInput: Dispatch<SetStateAction<MenuInput>>;
    setOpen: Dispatch<SetStateAction<boolean>>;
    setSlot: (element: HTMLElement | null) => void;
    /** Where a drilled-into submenu's rows are drawn: inside the menu, under a Back row. */
    slot: HTMLElement | null;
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
}

interface TargetProps {
    children: ReactNode;
}

export function ContextMenu(props: ContextMenuProps) {
    const { children, input: inputProp } = props;

    const [open, setOpen] = useState(false);
    const [input, setInput] = useState<MenuInput>(inputProp ?? 'mouse');
    const [drill, setDrill] = useState<null | string>(null);
    const [slot, setSlot] = useState<HTMLElement | null>(null);

    useEffect(() => {
        if (inputProp) setInput(inputProp);
    }, [inputProp]);

    const context = useMemo(
        () => ({
            drill,
            input,
            open,
            providedInput: inputProp,
            setDrill,
            setInput,
            setOpen,
            setSlot,
            slot,
        }),
        [drill, input, inputProp, open, slot],
    );

    return (
        <RadixContextMenu.Root
            onOpenChange={(next) => {
                setOpen(next);
                if (!next) setDrill(null);
            }}
        >
            <ContextMenuContext.Provider value={context}>{children}</ContextMenuContext.Provider>
        </RadixContextMenu.Root>
    );
}

function Content(props: ContentProps) {
    const { bottomStickyContent, children, stickyContent } = props;
    const { drill, input, open, setSlot } = useContext(ContextMenuContext) as ContextMenuContext;
    const isTouch = input === 'touch';

    return (
        <AnimatePresence>
            {open && (
                <RadixContextMenu.Portal forceMount>
                    <RadixContextMenu.Content asChild className={styles.content}>
                        <motion.div
                            animate="show"
                            className={styles.content}
                            data-input={isTouch ? 'touch' : undefined}
                            exit="hidden"
                            initial="hidden"
                            variants={animationVariants.fadeIn}
                        >
                            {!drill && stickyContent}
                            <ScrollArea className={styles.maxHeight}>
                                {isTouch ? (
                                    <>
                                        <div hidden={!!drill}>{children}</div>
                                        <div ref={setSlot} />
                                    </>
                                ) : (
                                    children
                                )}
                            </ScrollArea>
                            {!drill && bottomStickyContent}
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
 * Submenus in a touch-opened menu (data-input="touch") do not fly out beside the menu: the row drills in,
 * the menu shows the submenu's rows under a Back row, and Back returns. There is no hover to wait for.
 */
interface TouchSubmenuContext {
    disabled?: boolean;
    id: string;
}

function PopupSubmenu(props: SubmenuProps) {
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

function PopupSubmenuContent(props: SubmenuContentProps) {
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

function PopupSubmenuTarget(props: SubmenuTargetProps) {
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

const TouchSubmenuContext = createContext<null | TouchSubmenuContext>(null);

function Submenu(props: SubmenuProps) {
    const { input } = useContext(ContextMenuContext) as ContextMenuContext;

    if (input === 'touch') return <TouchSubmenu {...props} />;

    return <PopupSubmenu {...props} />;
}

function SubmenuContent(props: SubmenuContentProps) {
    const touch = useContext(TouchSubmenuContext);

    if (touch) return <TouchSubmenuContent {...props} id={touch.id} />;

    return <PopupSubmenuContent {...props} />;
}

function SubmenuTarget(props: SubmenuTargetProps) {
    const touch = useContext(TouchSubmenuContext);

    if (touch) return <TouchSubmenuTarget {...props} disabled={touch.disabled} id={touch.id} />;

    return <PopupSubmenuTarget {...props} />;
}

function TouchSubmenu(props: SubmenuProps) {
    const { children, disabled } = props;
    const id = useId();
    const context = useMemo(() => ({ disabled, id }), [disabled, id]);

    return <TouchSubmenuContext.Provider value={context}>{children}</TouchSubmenuContext.Provider>;
}

function TouchSubmenuContent(props: SubmenuContentProps & { id: string }) {
    const { children, id, leadingItemForFinger, stickyContent } = props;
    const { drill, setDrill, slot } = useContext(ContextMenuContext) as ContextMenuContext;
    const { t } = useTranslation();

    if (drill !== id || !slot) return null;

    return createPortal(
        <>
            <Item
                leftIcon="arrowLeftS"
                onSelect={(event) => {
                    event.preventDefault();
                    setDrill(null);
                }}
            >
                {t('common.back')}
            </Item>
            {stickyContent}
            {leadingItemForFinger}
            {children}
        </>,
        slot,
    );
}

function TouchSubmenuTarget(props: SubmenuTargetProps & { disabled?: boolean; id: string }) {
    const { children, disabled, id } = props;
    const { setDrill } = useContext(ContextMenuContext) as ContextMenuContext;

    // The click is stopped before the row's own Item sees it: a tap on Play, a radio or Add to playlist
    // drills in, and its action is the first item inside.
    return (
        <div
            className={clsx({ [styles.disabled]: disabled })}
            onClickCapture={(event) => {
                event.stopPropagation();
                event.preventDefault();
                if (!disabled) setDrill(id);
            }}
        >
            {children}
        </div>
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
