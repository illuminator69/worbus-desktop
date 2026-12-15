import { Suspense, type UIEvent, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, useLocation } from 'react-router';

import styles from './browse-frame.module.css';

import { BrowseTiles, TILE_NAME } from '/@/renderer/features/browse/components/browse-tiles';
import {
    BrowseFrameContext,
    clearBrowseLocation,
    recordBrowseLocation,
} from '/@/renderer/features/browse/hooks/use-browse-frame';
import { notchAfterScroll, tileForPath } from '/@/renderer/features/browse/model/browse-tiles';
import { Spinner } from '/@/shared/components/spinner/spinner';

/**
 * Browse as one place: a layout route around the hub and its five pages. The tile row is mounted once,
 * here, outside every page's scroll area, so a switch changes the row's state (its height, its ring)
 * and never rebuilds it. Once the page is scrolled the row folds to a 36 px notch, as the artist page's
 * header does, and gives the page its room back. The page's name is a visually hidden heading, the ringed tile names it on screen.
 */
export const BrowseFrame = () => {
    const { t } = useTranslation();
    const { key, pathname } = useLocation();
    const tile = tileForPath(pathname);

    useEffect(() => {
        recordBrowseLocation(key);
    }, [key]);
    useEffect(() => clearBrowseLocation, []);

    const value = useMemo(() => ({ inFrame: true }), []);

    // The row folds to a notch once the page under it is scrolled, and opens again at its top. Every
    // page brings its own scroller, so the frame listens for their scroll events on the way down.
    const [notch, setNotch] = useState(false);
    const [notchPath, setNotchPath] = useState(pathname);
    if (notchPath !== pathname) {
        // A new page starts at its top; a restored offset scrolls it and folds the row again.
        setNotchPath(pathname);
        setNotch(false);
    }
    const onScroll = (event: UIEvent<HTMLDivElement>) => {
        const scroller = event.target;
        if (!(scroller instanceof HTMLElement)) return;
        setNotch((was) =>
            notchAfterScroll(was, {
                room: scroller.scrollHeight - scroller.clientHeight,
                scrollTop: scroller.scrollTop,
            }),
        );
    };

    return (
        <BrowseFrameContext.Provider value={value}>
            <div className={styles.frame} data-browse-frame>
                <h1 className={styles.hidden}>
                    {t(tile ? TILE_NAME[tile] : 'naviConnect.browse.title')}
                </h1>
                <div className={styles.head} data-notch={notch}>
                    <BrowseTiles current={tile} notch={notch} />
                </div>
                <div className={styles.body} onScrollCapture={onScroll}>
                    <Suspense fallback={<Spinner container />}>
                        <Outlet />
                    </Suspense>
                </div>
            </div>
        </BrowseFrameContext.Provider>
    );
};

export default BrowseFrame;
