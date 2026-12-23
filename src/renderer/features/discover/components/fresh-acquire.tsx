import { useNavigate } from 'react-router';

import styles from './discover-row.module.css';

import { AcquireButton } from '/@/renderer/features/lbbot/components/acquire-button';
import { externalAlbumPath } from '/@/renderer/features/lbbot/utils/external-paths';
import { freshTileTarget } from '/@/renderer/features/lbbot/utils/fresh-order';
import { LbBotFreshRelease } from '/@/shared/types/lbbot-types';

/**
 * Get, on a Fresh tile: the shelf's and the Fresh page's one control. One tap to fetch it, but never
 * blind: it reviews lb-bot's ranked sources first and opens the picker whenever there is anything left
 * to decide. A row with no release group (the "All" scope brings some) offers nothing to fetch, and
 * neither does a release the library holds.
 */
export const FreshAcquire = ({ release }: { release: LbBotFreshRelease }) => {
    const navigate = useNavigate();
    const target = freshTileTarget(release);
    if (target?.kind !== 'external' || release.releaseOwned) return null;
    return (
        <AcquireButton
            artist={release.artist}
            className={styles.action}
            onReview={() => navigate(externalAlbumPath(release))}
            rgid={target.rgid}
            title={release.releaseName}
        />
    );
};
