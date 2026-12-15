import { type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';

import styles from './browse-tiles.module.css';

import { useBrowseCaps } from '/@/renderer/features/browse/hooks/use-browse-caps';
import {
    browseTiles,
    type Tile,
    TILE_HUE,
    TILE_PATH,
} from '/@/renderer/features/browse/model/browse-tiles';

export const TILE_NAME: Record<Tile, string> = {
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

/**
 * The five Browse tiles, mounted once by the Browse frame. `current === null` is the hub: 116 px, full
 * colour. On a Browse page the same tiles are a switcher: 72 px, the chosen one ringed, the others
 * dimmed. On a sub-page of a tile (`/fresh/following`) its tile stays ringed but is still a way back to the
 * tile's own page. With `notch` (the page is scrolled) every tile is a 36 px pill with its name alone.
 * A switch is a `navigate()`, so every switch is a history entry and Back walks back through
 * the pages and then to the hub; the row's height eases between the two states.
 */
export const BrowseTiles = ({
    current,
    notch = false,
}: {
    current: null | Tile;
    notch?: boolean;
}) => {
    const { t } = useTranslation();
    const navigate = useNavigate();
    const { pathname } = useLocation();
    const tiles = browseTiles(useBrowseCaps());
    const compact = current !== null;

    return (
        <div className={styles.row} data-browse-tiles data-notch={notch}>
            {tiles.map((tile) => {
                const [a, b] = TILE_HUE[tile];
                return (
                    <button
                        aria-current={pathname === TILE_PATH[tile] ? 'page' : undefined}
                        className={styles.tile}
                        data-state={compact ? (current === tile ? 'current' : 'other') : 'hub'}
                        key={tile}
                        onClick={() => pathname !== TILE_PATH[tile] && navigate(TILE_PATH[tile])}
                        style={
                            {
                                '--tile-a': `hsl(${a} 55% 38%)`,
                                '--tile-b': `hsl(${b} 55% 26%)`,
                            } as CSSProperties
                        }
                        type="button"
                    >
                        <span className={styles.name}>{t(TILE_NAME[tile])}</span>
                        <span className={styles.line}>{t(LINE[tile])}</span>
                    </button>
                );
            })}
        </div>
    );
};
