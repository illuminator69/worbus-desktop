import clsx from 'clsx';
import {
    type KeyboardEvent,
    ReactNode,
    RefObject,
    useEffect,
    useRef,
    useState,
    useSyncExternalStore,
} from 'react';
import { useTranslation } from 'react-i18next';

import styles from './page-box.module.css';
import { escapePressed, pageBoxes, type PageBoxOpener } from './page-boxes';

import gapStyles from '/@/renderer/features/lbbot/components/gap-box.module.css';
import { useKeepTopInView } from '/@/renderer/features/lbbot/hooks/use-keep-top-in-view';
import { afterMotion } from '/@/renderer/features/motion/after-motion';
import { Fold } from '/@/renderer/features/motion/fold';
import { GROW_MS } from '/@/renderer/features/motion/grow';
import { GrowBox } from '/@/renderer/features/motion/grow-box';
import { ActionIcon } from '/@/shared/components/action-icon/action-icon';

const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * A `Fold` in a column with a gap (`Stack`): closed, it takes back the gap above it, so a box with
 * nothing unfolded has no empty band; open, the gap is there.
 */
export const TuckedFold = ({
    children,
    gap,
    name,
    open,
}: {
    children: ReactNode;
    /** The column's own gap, as a CSS length. */
    gap: string;
    name: string;
    open: boolean;
}) => (
    <div style={{ marginTop: `calc(-1 * ${gap})` }}>
        <Fold name={name} open={open}>
            <div style={{ paddingTop: gap }}>{children}</div>
        </Fold>
    </div>
);

/** Any change of a box's stage may leave it shorter (a list turning into one line). */
const anyChange = () => true;

export const usePageBoxOpen = (key: string): boolean =>
    useSyncExternalStore(pageBoxes.subscribe, () => pageBoxes.isOpen(key));

/** The control that opens a box, as the store keeps it: focus comes back without moving the page. */
export const openerOf = (element: Element | null | undefined): null | PageBoxOpener =>
    element instanceof HTMLElement && element !== document.body
        ? {
              focus: () => element.focus({ preventScroll: true }),
              get isConnected() {
                  return element.isConnected;
              },
          }
        : null;

/**
 * Whether what a `Fold` holds is drawn: while it is open, and while it folds away, so it folds with
 * its last view in it and a closed one keeps no old pick. `onGone` is told once it is gone.
 */
export const useDrawnWhileFolding = (open: boolean, onGone?: () => void): boolean => {
    const [was, setWas] = useState(open);
    const [leaving, setLeaving] = useState(false);
    if (was !== open) {
        setWas(open);
        setLeaving(!open);
    }
    const gone = useRef(onGone);
    useEffect(() => {
        gone.current = onGone;
    }, [onGone]);
    useEffect(() => {
        if (!leaving) return undefined;
        // Under reduced motion there is no transition to wait for.
        const id = window.setTimeout(() => setLeaving(false), reducedMotion() ? 0 : GROW_MS + 60);
        return () => {
            window.clearTimeout(id);
            gone.current?.();
        };
    }, [leaving]);
    return open || leaving;
};

/**
 * The control that had focus went with a change of `stage` (Apply turning into progress): focus stays
 * in the box, so Escape still closes it, instead of falling to the page.
 */
export const useFocusStaysInBox = (inside: RefObject<HTMLElement | null>, stage: string) => {
    const last = useRef(stage);
    useEffect(() => {
        if (last.current === stage) return;
        last.current = stage;
        if (document.activeElement !== document.body) return;
        inside.current?.closest<HTMLElement>('[data-page-box]')?.focus({ preventScroll: true });
    }, [inside, stage]);
};

/** Whether the component is still there when an answer comes back: if not, its refusal is a toast. */
export const useMountedRef = (): RefObject<boolean> => {
    const mounted = useRef(false);
    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
        };
    }, []);
    return mounted;
};

interface PageBoxProps {
    boxKey: string;
    children: ReactNode;
    /** Where the cursor goes when the box is opened; the box itself when not given. */
    focusFirst?: RefObject<HTMLElement | null>;
    /** Once the box has closed and folded away. */
    onClose?: () => void;
    /** What the box is showing: when it changes to something shorter, the box's top stays in view. */
    stage?: string;
    sub?: ReactNode;
    title: string;
}

/**
 * A box in the page that is not there until asked for (`pageBoxes`), on the Fill gaps surface: what a
 * pop-up window did for one album or artist, with the page still in view. It never scrolls inside
 * itself, follows its content's height and folds both ways. Escape inside closes it.
 */
export const PageBox = ({
    boxKey,
    children,
    focusFirst,
    onClose,
    stage = '',
    sub,
    title,
}: PageBoxProps) => {
    const { t } = useTranslation();
    const open = usePageBoxOpen(boxKey);
    const asks = useSyncExternalStore(pageBoxes.subscribe, () => pageBoxes.askCount(boxKey));
    const drawn = useDrawnWhileFolding(open, onClose);
    const section = useRef<HTMLElement>(null);
    useKeepTopInView(section, stage, anyChange);

    // Each ask brings the box into view once it has its size; the ask is taken only then, so an
    // effect run twice (or a page still arriving) does not lose it.
    useEffect(() => {
        const fold = section.current?.parentElement?.parentElement;
        if (!asks || !fold) return undefined;
        return afterMotion(fold, () => {
            const el = section.current;
            const ask = pageBoxes.takeAsk(boxKey);
            if (!el || !ask) return;
            el.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'nearest' });
            if (ask === 'focus' && !el.contains(document.activeElement)) {
                (focusFirst?.current ?? el).focus({ preventScroll: true });
            }
        });
    }, [asks, boxKey, focusFirst]);

    const onKeyDown = (event: KeyboardEvent) => {
        if (escapePressed(event) && !event.defaultPrevented) {
            event.stopPropagation();
            pageBoxes.close(boxKey);
            return;
        }
        // Enter and Space belong to the control they are pressed on, not to the app-wide play keys.
        if ((event.key === 'Enter' || event.key === ' ') && event.target !== section.current) {
            event.stopPropagation();
        }
    };

    return (
        <Fold name="page-box" open={open}>
            <section
                aria-label={title}
                className={clsx(drawn && gapStyles.wrap, styles.section)}
                data-page-box={boxKey}
                onKeyDown={onKeyDown}
                ref={section}
                tabIndex={-1}
            >
                {drawn && (
                    <GrowBox className={clsx(gapStyles.box, styles.surface)} name="page-box">
                        <div className={styles.head}>
                            <div className={gapStyles.titles}>
                                <h2 className={styles.title}>{title}</h2>
                                {sub && <div className={gapStyles.sub}>{sub}</div>}
                            </div>
                            <ActionIcon
                                aria-label={t('common.close')}
                                icon="x"
                                onClick={() => pageBoxes.close(boxKey)}
                                variant="transparent"
                            />
                        </div>
                        <div className={styles.body}>{children}</div>
                    </GrowBox>
                )}
            </section>
        </Fold>
    );
};
