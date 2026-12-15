import { Suspense, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Outlet, useLocation } from 'react-router';

import styles from './browse-frame.module.css';

import { BrowseTiles, TILE_NAME } from '/@/renderer/features/browse/components/browse-tiles';
import {
    BrowseFrameContext,
    clearBrowseLocation,
    recordBrowseLocation,
} from '/@/renderer/features/browse/hooks/use-browse-frame';
import { tileForPath } from '/@/renderer/features/browse/model/browse-tiles';
import { Spinner } from '/@/shared/components/spinner/spinner';

/**
 * Browse as one place: a layout route around the hub and its five pages. The tile row is mounted once,
 * here, outside every page's scroll area, so a switch changes the row's state (its height, its ring)
 * and never rebuilds it. The page's name is a visually hidden heading, the ringed tile names it on screen.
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

    return (
        <BrowseFrameContext.Provider value={value}>
            <div className={styles.frame} data-browse-frame>
                <h1 className={styles.hidden}>
                    {t(tile ? TILE_NAME[tile] : 'naviConnect.browse.title')}
                </h1>
                <div className={styles.head}>
                    <BrowseTiles current={tile} />
                </div>
                <div className={styles.body}>
                    <Suspense fallback={<Spinner container />}>
                        <Outlet />
                    </Suspense>
                </div>
            </div>
        </BrowseFrameContext.Provider>
    );
};

export default BrowseFrame;
