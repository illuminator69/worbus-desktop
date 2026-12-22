import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import { type MatchView } from '/@/renderer/features/lbbot/album-match-rules';
import { openAlbumMatch } from '/@/renderer/features/lbbot/hooks/follow-album-job';
import { useAlbumOverrideControls } from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { openerOf } from '/@/renderer/features/page-box/page-box';
import { pageBoxes, pageBoxKey } from '/@/renderer/features/page-box/page-boxes';
import { Button } from '/@/shared/components/button/button';
import { Icon } from '/@/shared/components/icon/icon';
import { Album } from '/@/shared/types/domain-types';
import { ServerType } from '/@/shared/types/types';

/**
 * Whether the album page offers "Fix match" and "Change cover" (I-022): the hub advertises the write
 * route, no answer has said this lb-bot is older, the account may, and the library is Navidrome's,
 * whose album ids lb-bot speaks.
 */
export const useAlbumFixOffered = (album: Album | undefined): boolean => {
    const controls = useAlbumOverrideControls();
    return controls && album?._serverType === ServerType.NAVIDROME;
};

/** The two buttons of the album's box, right above it: each opens its view, or closes it again. */
export const AlbumFixButtons = ({ albumId }: { albumId: string }) => {
    const { t } = useTranslation();
    const key = pageBoxKey('albumMatch', albumId);
    const open = useSyncExternalStore(pageBoxes.subscribe, () => pageBoxes.viewOf(key));
    const toggle = (view: MatchView, button: HTMLElement) => {
        if (pageBoxes.viewOf(key) === view) pageBoxes.close(key);
        else openAlbumMatch(albumId, openerOf(button), view);
    };
    return (
        <>
            <Button
                aria-expanded={open === 'match'}
                data-fix-match=""
                leftSection={<Icon icon="brandMusicBrainz" />}
                onClick={(event) => toggle('match', event.currentTarget)}
                size="compact-sm"
                variant="default"
            >
                {t('naviConnect.matchBox.fixMatch')}
            </Button>
            <Button
                aria-expanded={open === 'cover'}
                data-change-cover=""
                leftSection={<Icon icon="image" />}
                onClick={(event) => toggle('cover', event.currentTarget)}
                size="compact-sm"
                variant="default"
            >
                {t('naviConnect.matchBox.changeCover')}
            </Button>
        </>
    );
};
