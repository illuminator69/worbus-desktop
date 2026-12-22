import { RefObject, useEffect, useRef } from 'react';

import styles from './page-box.module.css';

import { afterMotion } from '/@/renderer/features/motion/after-motion';
import { USER_INPUT } from '/@/renderer/features/motion/scroll-parent';

/** For the element `useReveal` brings into view: it stops short of the sticky bars and the edge. */
export const revealClass = styles.reveal;

/**
 * What a press unfolded is in view once it has its size: a box opened at the foot of the window has
 * nothing of a picked edition's Apply on the screen otherwise. The page moves no further than that,
 * not at all when it is in view already, and not once the user has pressed or scrolled again. `what`
 * names what is there now, '' for nothing; each new name counts, the one it starts with does not.
 */
export const useReveal = (ref: RefObject<HTMLElement | null>, what: string) => {
    const last = useRef(what);
    useEffect(() => {
        const el = ref.current;
        const isNew = last.current !== what;
        last.current = what;
        if (!isNew || !what || !el) return undefined;
        const cancel = afterMotion(el, () => {
            const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
            stop();
        });
        const stop = () => {
            cancel();
            USER_INPUT.forEach((name) => window.removeEventListener(name, stop, true));
        };
        USER_INPUT.forEach((name) =>
            window.addEventListener(name, stop, { capture: true, passive: true }),
        );
        return stop;
    }, [ref, what]);
};
