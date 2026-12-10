import clsx from 'clsx';
import { type CSSProperties, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import styles from './browse-tiles.module.css';

import { useBrowseCaps } from '/@/renderer/features/browse/hooks/use-browse-caps';
import { browseTiles, type Tile } from '/@/renderer/features/browse/model/browse-tiles';
import { AppRoute } from '/@/renderer/router/routes';
import { tintHues } from '/@/shared/components/animations/tint-hues';

export const TILE_PATH: Record<Tile, string> = {
    charts: '/browse/charts',
    discover: AppRoute.EXPLORE,
    fresh: AppRoute.FRESH,
    genres: `${AppRoute.LIBRARY_GENRES}?from=browse`,
    picks: '/browse/picks',
};

const NAME: Record<Tile, string> = {
    charts: 'naviConnect.browse.charts',
    discover: 'naviConnect.browse.discover',
    fresh: 'naviConnect.browse.fresh',
    genres: 'naviConnect.browse.genres',
    picks: 'naviConnect.browse.picks',
};

const LINE: Record<Tile, string> = {
    charts: 'naviConnect.browse.chartsLine',
    discover: 'naviConnect.browse.discoverLine',
    fresh: 'naviConnect.browse.freshLine',
    genres: 'naviConnect.browse.genresLine',
    picks: 'naviConnect.browse.picksLine',
};

// Whether the last tile row on screen was the hub's: only then does the compact row play its compress.
let cameFromHub = false;

/**
 * The five Browse tiles. `current === null` is the hub: 116 px, full colour. On a Browse page the same
 * tiles are a switcher: 72 px, the chosen one ringed, the others dimmed. A switch is a `navigate()`, so
 * every switch is a history entry and Back walks back through the pages and then to the hub.
 */
export const BrowseTiles = ({ current }: { current: null | Tile }) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const tiles = browseTiles(useBrowseCaps());
    const compact = current !== null;
    const [compress] = useState(() => compact && cameFromHub);
    useEffect(() => {
        cameFromHub = !compact;
    }, [compact]);

    return (
        <div className={clsx(styles.row, compact && styles.compact, compress && styles.compress)}>
            {tiles.map((tile) => {
                const [a, b] = tintHues(tile);
                return (
                    <button
                        aria-current={current === tile ? 'page' : undefined}
                        className={styles.tile}
                        data-state={compact ? (current === tile ? 'current' : 'other') : 'hub'}
                        key={tile}
                        onClick={() => current !== tile && navigate(TILE_PATH[tile])}
                        style={
                            {
                                '--tile-a': `hsl(${a} 55% 38%)`,
                                '--tile-b': `hsl(${b} 55% 26%)`,
                            } as CSSProperties
                        }
                        type="button"
                    >
                        <span className={styles.name}>{t(NAME[tile])}</span>
                        <span className={styles.line}>{t(LINE[tile])}</span>
                    </button>
                );
            })}
        </div>
    );
};
