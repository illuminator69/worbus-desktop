import clsx from 'clsx';
import {
    type MouseEvent,
    type ReactNode,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
} from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import {
    heroActionsFit,
    type HeroActionsFit,
    type HeroActionsWidths,
    naturalRowWidth,
    rememberWidth,
} from './hero-actions-fit';
import styles from './hero-actions.module.css';

import { useIsMutatingCreateFavorite } from '/@/renderer/features/shared/mutations/create-favorite-mutation';
import { useIsMutatingDeleteFavorite } from '/@/renderer/features/shared/mutations/delete-favorite-mutation';
import { useIsMutatingRating } from '/@/renderer/features/shared/mutations/set-rating-mutation';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';
import chipStyles from '/@/shared/components/chip/chip.module.css';
import { DropdownMenu } from '/@/shared/components/dropdown-menu/dropdown-menu';
import { AppIconSelection, Icon } from '/@/shared/components/icon/icon';
import { Rating } from '/@/shared/components/rating/rating';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Tooltip } from '/@/shared/components/tooltip/tooltip';

/** One labelled button in the row: a link when it has `to`, a button otherwise. */
export interface HeroAction {
    /** Disabled with a spinner in place of its icon (the player fetching a radio). */
    busy?: boolean;
    /** What the button opens under the hero is open (`aria-expanded`). */
    expanded?: boolean;
    /** Required: a narrow column folds the button to it (B-284). */
    icon: AppIconSelection;
    /** Its label stays when the row folds: an action whose icon alone says nothing. */
    keepLabel?: boolean;
    key: string;
    label: string;
    /**
     * A reserved place on its way out (B-504): the width, padding and gap collapse over the fold's
     * time so the buttons after it slide left instead of jumping.
     */
    leaving?: boolean;
    /** In a row too narrow for its icons it leaves for the "..." menu, which must offer it. */
    lesser?: boolean;
    /**
     * A menu the button opens instead of `onClick` (Follow an artist: "Following" opens the types,
     * the switch and Unfollow). Set (null while there is no menu to open, when the click is
     * `onClick`), the button always sits under the one menu wrapper, so changing between the two
     * never remounts it and focus stays on it (review M1). Such a button has no Tooltip: folded,
     * its label is its name.
     */
    menu?: ReactNode;
    onClick?: () => void;
    /**
     * Its place is kept but it is not shown (and not reachable): an action whose answer is still
     * on its way, so it appearing later moves nothing (discovery stage 2, Ruling 11).
     */
    reserved?: boolean;
    /** The longest label this button can show: its width is kept for it, so changing between
     *  labels ("Follow", "Following") moves nothing in the row. */
    sizer?: string;
    to?: string;
    variant: 'accent-outline' | 'filled' | 'outline';
}

interface HeroActionsProps {
    actions: HeroAction[];
    favorite?: boolean;
    onFavorite?: () => void;
    /** `moved`: the keys of the `lesser` actions that are in the menu and not in the row. */
    onMore?: (e: MouseEvent<HTMLButtonElement>, moved: string[]) => void;
    onPlay: () => void;
    onRating?: (n: number) => void;
    rating?: number;
    /** The menu has the rating too, so a row that is still too narrow gives it up last. */
    ratingInMenu?: boolean;
}

/** The rating's place among the lesser controls. */
const RATING = 'rating';

/**
 * A hero button under a menu wrapper (`HeroAction.menu` set): the menu opens only while there is one
 * to open; without one the click is `onClick`. One element in both states, so focus stays.
 */
const MenuAction = ({
    action,
    content,
    folded,
}: {
    action: HeroAction;
    content: ReactNode;
    folded: boolean;
}) => {
    const [opened, setOpened] = useState(false);
    return (
        <DropdownMenu
            onChange={(open) => setOpened(open && !!action.menu)}
            opened={opened && !!action.menu}
            position="bottom-start"
        >
            <DropdownMenu.Target>
                <button
                    aria-hidden={action.reserved || undefined}
                    aria-label={folded ? action.label : undefined}
                    className={clsx(chipStyles.chip, styles.button)}
                    data-variant={action.variant}
                    disabled={action.busy || action.reserved}
                    onClick={action.menu ? undefined : action.onClick}
                    style={action.reserved ? { visibility: 'hidden' } : undefined}
                    tabIndex={action.reserved ? -1 : undefined}
                    title={folded ? action.label : undefined}
                    type="button"
                >
                    {content}
                </button>
            </DropdownMenu.Target>
            <DropdownMenu.Dropdown>{action.menu}</DropdownMenu.Dropdown>
        </DropdownMenu>
    );
};

/**
 * The board's action row under a hero header (`.cta`): the round Play on the accent, the labelled
 * buttons, then rating, favourite and more at the right.
 *
 * B-284: it keeps one line as long as it can, because the hero sits its photo on the text column's
 * bottom edge and a second line hangs the photo below the title. A column narrower than the row
 * folds the labelled buttons to their icons (the label stays their name and their tooltip); one
 * narrower than that moves the lesser controls into the "..." menu, from the last; only then does it
 * wrap, the end group starting its line at the left. The fit comes
 * from the row's own measured widths (`hero-actions-fit.ts`), re-measured whenever the row or an
 * item changes size, a mode is shown or a web font arrives, and set before paint, so a resize never
 * shows a wrapped row first. The full row never wraps, so folding it leaves the row's height alone
 * (no "ResizeObserver loop" error); only a folded row wraps, in layout, when even it does not fit.
 */
export const HeroActions = ({
    actions,
    favorite,
    onFavorite,
    onMore,
    onPlay,
    onRating,
    rating,
    ratingInMenu,
}: HeroActionsProps) => {
    const { t } = useTranslation();
    const isMutatingRating = useIsMutatingRating();
    const isMutatingCreateFavorite = useIsMutatingCreateFavorite();
    const isMutatingDeleteFavorite = useIsMutatingDeleteFavorite();
    const isMutatingFavorite = isMutatingCreateFavorite || isMutatingDeleteFavorite;

    // A web font arriving after the first measure: the labels' width changes even while they are
    // hidden (icons), where no observer can see it, so both widths are measured again.
    const [fontsLoaded, setFontsLoaded] = useState(0);
    useEffect(() => {
        const onLoaded = () => setFontsLoaded((count) => count + 1);
        document.fonts.addEventListener('loadingdone', onLoaded);
        return () => document.fonts.removeEventListener('loadingdone', onLoaded);
    }, []);

    // The controls that may leave for the menu, in the order they do.
    const lesser = actions
        .filter((action) => action.lesser)
        .map((action) => action.key)
        .reverse();
    if (onRating && ratingInMenu) lesser.push(RATING);

    // What the row holds: a change (a language, the rating switched on, a font) invalidates both
    // widths.
    const contentKey = JSON.stringify([
        actions.map((action) => [action.label, action.icon, action.keepLabel]),
        !!onRating,
        !!onFavorite,
        !!onMore,
        lesser,
        fontsLoaded,
    ]);
    const rowRef = useRef<HTMLDivElement>(null);
    const [fit, setFit] = useState<HeroActionsFit & { widths: HeroActionsWidths }>(() => ({
        mode: 'full',
        moved: 0,
        widths: { key: contentKey },
    }));
    const { mode } = fit;
    const moved = lesser.slice(0, fit.moved);
    const rowFolded = mode !== 'full';

    // Measures what is on screen (the mode last committed) and decides again. Read from effects
    // only, through a ref, so the observer below always runs the latest one.
    const measureRef = useRef<() => void>(() => {});
    useLayoutEffect(() => {
        measureRef.current = () => {
            const row = rowRef.current;
            if (!row) return;
            const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
            const items = Array.from(row.children, (item) => item.getBoundingClientRect().width);
            const available = row.getBoundingClientRect().width;
            // Each lesser control with the gap it takes along (the rating's is its group's).
            const sizes = lesser.map((key) => {
                const item = row.querySelector(`[data-lesser='${key}']`);
                if (!item?.parentElement) return undefined;
                const around = parseFloat(getComputedStyle(item.parentElement).columnGap) || 0;
                return item.getBoundingClientRect().width + around;
            });
            setFit((previous) => {
                const widths = rememberWidth(
                    previous.widths,
                    contentKey,
                    previous,
                    naturalRowWidth(items, gap),
                    sizes,
                );
                const next = heroActionsFit(available, widths);
                return widths === previous.widths &&
                    next.mode === previous.mode &&
                    next.moved === previous.moved
                    ? previous
                    : { ...next, widths };
            });
        };
        // A new mode or new contents is measured before the browser paints it. Not on every
        // render: a parent re-rendering (the player) must not force a layout read.
        measureRef.current();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [mode, fit.moved, contentKey]);

    useEffect(() => {
        const row = rowRef.current;
        if (!row) return undefined;
        // The column resizing, and an item resizing (a font arriving, the rating appearing).
        // Flushed at once so the new mode is laid out in the same frame as the resize.
        const observer = new ResizeObserver(() => flushSync(() => measureRef.current()));
        observer.observe(row);
        for (const item of Array.from(row.children)) observer.observe(item);
        return () => observer.disconnect();
    }, [contentKey, fit.moved]);

    return (
        <div className={styles.row} data-mode={mode} ref={rowRef}>
            <button
                aria-label={t('player.play')}
                className={clsx(chipStyles.chip, styles.play)}
                data-variant="filled"
                onClick={onPlay}
                type="button"
            >
                <Icon icon="mediaPlay" size={22} />
            </button>
            {actions.map((action) => {
                if (moved.includes(action.key)) return null;
                const folded = rowFolded && !action.keepLabel;
                const content = (
                    <>
                        {action.busy ? (
                            <Spinner size={16} />
                        ) : (
                            <Icon icon={action.icon} size={16} />
                        )}
                        <span className={styles.label} data-sizer={action.sizer}>
                            {action.label}
                        </span>
                    </>
                );
                if (action.menu !== undefined) {
                    return (
                        <MenuAction
                            action={action}
                            content={content}
                            folded={folded}
                            key={action.key}
                        />
                    );
                }
                return (
                    <Tooltip disabled={!folded} key={action.key} label={action.label}>
                        {action.to ? (
                            <Link
                                aria-label={folded ? action.label : undefined}
                                className={clsx(chipStyles.chip, styles.button)}
                                data-lesser={action.lesser ? action.key : undefined}
                                data-variant={action.variant}
                                onClick={action.onClick}
                                to={action.to}
                            >
                                {content}
                            </Link>
                        ) : (
                            <button
                                aria-busy={action.busy || undefined}
                                aria-expanded={action.expanded}
                                aria-hidden={action.reserved || undefined}
                                aria-label={folded ? action.label : undefined}
                                className={clsx(chipStyles.chip, styles.button)}
                                data-keep-label={action.keepLabel ? 'true' : undefined}
                                data-leaving={action.leaving ? 'true' : undefined}
                                data-lesser={action.lesser ? action.key : undefined}
                                data-reserved={action.reserved ? 'true' : undefined}
                                data-variant={action.variant}
                                disabled={action.busy || action.reserved}
                                onClick={action.onClick}
                                style={action.reserved ? { visibility: 'hidden' } : undefined}
                                tabIndex={action.reserved ? -1 : undefined}
                                type="button"
                            >
                                {content}
                            </button>
                        )}
                    </Tooltip>
                );
            })}
            {(onRating || onFavorite || onMore) && (
                <div className={styles.end}>
                    {onRating && !moved.includes(RATING) && (
                        <div data-lesser={ratingInMenu ? RATING : undefined}>
                            <Rating
                                busy={isMutatingRating}
                                onChange={onRating}
                                size="md"
                                value={rating || 0}
                            />
                        </div>
                    )}
                    {onFavorite && (
                        <ActionIcon
                            aria-label={t(
                                favorite ? 'action.removeFromFavorites' : 'action.addToFavorites',
                            )}
                            disabled={isMutatingFavorite}
                            icon="favorite"
                            iconProps={{ fill: favorite ? 'primary' : undefined }}
                            onClick={onFavorite}
                            size="lg"
                            variant="transparent"
                        />
                    )}
                    {onMore && (
                        <ActionIcon
                            aria-label={t('page.library.more')}
                            icon="ellipsisHorizontal"
                            onClick={(e) => onMore(e, moved)}
                            size="lg"
                            variant="transparent"
                        />
                    )}
                </div>
            )}
        </div>
    );
};
