import clsx from 'clsx';
import { type KeyboardEvent, ReactNode, useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './unfolding-row.module.css';

import { Fold } from '/@/renderer/features/motion/fold';
import { GrowBox } from '/@/renderer/features/motion/grow-box';
import { useDrawnWhileFolding, useFocusStaysInside } from '/@/renderer/features/page-box/page-box';
import { escapePressed } from '/@/renderer/features/page-box/page-boxes';
import { revealClass, useReveal } from '/@/renderer/features/page-box/use-reveal';
import { NameField } from '/@/renderer/features/shared/components/name-field';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import { ContextMenu } from '/@/shared/components/context-menu/context-menu';
import { DropdownMenu } from '/@/shared/components/dropdown-menu/dropdown-menu';
import { Text } from '/@/shared/components/text/text';

export interface RowMenuItem {
    disabled?: boolean;
    label: string;
    onSelect: () => void;
    /** It opens a field that takes the cursor, so the menu does not give focus back. */
    takesFocus?: boolean;
}

/** One list for both menus: the "..." button and a right-click, as on the app's cards. */
export const RowMenus = ({
    children,
    items,
}: {
    /** The target of the right-click, given the "..." button's own menu to place. */
    children: (dropdown: ReactNode) => ReactNode;
    items: readonly RowMenuItem[];
}) => (
    <ContextMenu>
        <ContextMenu.Target>
            {children(
                <DropdownMenu.Dropdown>
                    {items.map((item) => (
                        <DropdownMenu.Item
                            disabled={item.disabled}
                            key={item.label}
                            onClick={item.onSelect}
                        >
                            {item.label}
                        </DropdownMenu.Item>
                    ))}
                </DropdownMenu.Dropdown>,
            )}
        </ContextMenu.Target>
        <RowContextItems items={items} />
    </ContextMenu>
);

const RowContextItems = ({ items }: { items: readonly RowMenuItem[] }) => {
    const takesFocus = useRef(false);
    return (
        <ContextMenu.Content
            onCloseAutoFocus={(event) => {
                if (takesFocus.current) event.preventDefault();
                takesFocus.current = false;
            }}
        >
            {items.map((item) => (
                <ContextMenu.Item
                    disabled={item.disabled}
                    key={item.label}
                    onSelect={() => {
                        takesFocus.current = !!item.takesFocus;
                        item.onSelect();
                    }}
                >
                    {item.label}
                </ContextMenu.Item>
            ))}
        </ContextMenu.Content>
    );
};

const RowPanel = ({ children, label }: { children: ReactNode; label: string }) => {
    const ref = useRef<HTMLDivElement>(null);
    useFocusStaysInside(ref);
    return (
        <div aria-label={label} className={styles.panel} ref={ref} role="group" tabIndex={-1}>
            {children}
        </div>
    );
};

interface UnfoldingRowProps {
    /** Given the art's class; drawn at 56 px, like every fork list row. */
    art: (className: string) => ReactNode;
    /** What the row unfolds; drawn only while it is open or folding away. */
    children: ReactNode;
    /** The press on the row itself is off (it is building, or this build cannot play it). */
    disabled?: boolean;
    /** Under the title, muted. */
    lines: readonly string[];
    menu: readonly RowMenuItem[];
    /** Escape in the row, and the arrow while it is open. */
    onFold: () => void;
    onPress: () => void;
    onUnfold: () => void;
    /** Something is unfolded: the songs, or a line of its own. */
    open: boolean;
    rename?: null | {
        allowEmpty?: boolean;
        initial: string;
        label: string;
        onCancel: () => void;
        onSubmit: (name: string) => void;
    };
    /** The arrow's half of `open`, and whether there is an arrow at all. */
    songs: { canOpen: boolean; label: string; open: boolean };
    title: string;
}

/**
 * A row of a list page whose contents open in it (I-087): a press on the row plays, the arrow unfolds
 * its songs under it, and a rename happens where the name stands. The rows around it stay in view.
 */
export const UnfoldingRow = ({
    art,
    children,
    disabled,
    lines,
    menu,
    onFold,
    onPress,
    onUnfold,
    open,
    rename,
    songs,
    title,
}: UnfoldingRowProps) => {
    const { t } = useTranslation();
    const item = useRef<HTMLDivElement>(null);
    const panel = useRef<HTMLDivElement>(null);
    const main = useRef<HTMLButtonElement>(null);
    const arrow = useRef<HTMLButtonElement>(null);
    const more = useRef<HTMLButtonElement>(null);
    const drawn = useDrawnWhileFolding(open);
    useReveal(item, open ? 'open' : '');

    // Folded from inside (Escape, Cancel, Resume): focus goes to the arrow, not to nothing. The same
    // for the name's field, which gives its place back to the row's button.
    const renaming = !!rename;
    const was = useRef({ open, renaming });
    useLayoutEffect(() => {
        const before = was.current;
        was.current = { open, renaming };
        if (before.open && !open && panel.current?.contains(document.activeElement)) {
            (arrow.current ?? main.current)?.focus({ preventScroll: true });
        }
        if (before.renaming && !renaming && document.activeElement === document.body) {
            const back = [main, arrow, more].find((ref) => ref.current && !ref.current.disabled);
            back?.current?.focus({ preventScroll: true });
        }
    }, [open, renaming]);

    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        // A menu's keys bubble here through React though its items are elsewhere in the page.
        if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) return;
        if (escapePressed(event) && open) {
            event.stopPropagation();
            onFold();
            return;
        }
        // Enter and Space belong to the control they are pressed on, not to the app-wide play keys.
        if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
    };

    const words = (
        <div className={styles.meta}>
            {rename ? (
                <NameField {...rename} />
            ) : (
                <Text lineClamp={1} size="md" weight={600}>
                    {title}
                </Text>
            )}
            {!rename &&
                lines.map((line, index) => (
                    <Text isMuted key={index} lineClamp={1} size={index === 0 ? 'sm' : 'xs'}>
                        {line}
                    </Text>
                ))}
        </div>
    );

    return (
        <div className={clsx(styles.item, revealClass)} onKeyDown={onKeyDown} ref={item}>
            <RowMenus items={menu}>
                {(dropdown) => (
                    <div className={styles.row}>
                        {rename ? (
                            <div className={styles.main} data-renaming="true">
                                {art(styles.art)}
                                {words}
                            </div>
                        ) : (
                            <button
                                className={styles.main}
                                disabled={disabled}
                                onClick={onPress}
                                ref={main}
                                type="button"
                            >
                                {art(styles.art)}
                                {words}
                            </button>
                        )}
                        {songs.canOpen && (
                            <ActionIcon
                                aria-expanded={songs.open}
                                aria-label={songs.label}
                                className={styles.arrow}
                                data-open={songs.open}
                                data-row-songs=""
                                icon="arrowDownS"
                                onClick={songs.open ? onFold : onUnfold}
                                ref={arrow}
                                size="sm"
                                variant="subtle"
                            />
                        )}
                        <DropdownMenu>
                            <DropdownMenu.Target>
                                <ActionIcon
                                    aria-label={t('action.moreOptions')}
                                    icon="ellipsisHorizontal"
                                    ref={more}
                                    size="sm"
                                    variant="subtle"
                                />
                            </DropdownMenu.Target>
                            {dropdown}
                        </DropdownMenu>
                    </div>
                )}
            </RowMenus>
            <div ref={panel}>
                <Fold name="row-songs" open={open}>
                    {drawn && (
                        <GrowBox name="row-songs">
                            <RowPanel label={title}>{children}</RowPanel>
                        </GrowBox>
                    )}
                </Fold>
            </div>
        </div>
    );
};
