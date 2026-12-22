import { generatePath, useNavigate } from 'react-router';

import { openAlbumMatch } from '/@/renderer/features/lbbot/hooks/follow-album-job';
import { useAlbumOverrideControls } from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { currentRoutePath } from '/@/renderer/features/lbbot/utils/leave-page';
import { type PageBoxOpener } from '/@/renderer/features/page-box/page-boxes';
import { AppRoute } from '/@/renderer/router/routes';
import { ContextMenu } from '/@/shared/components/context-menu/context-menu';
import { Album } from '/@/shared/types/domain-types';
import { ServerType } from '/@/shared/types/types';

interface FixAlbumMatchActionProps {
    album: Album | undefined;
    /** The box takes focus: the menu must not give it back to its own opener. */
    onOpenBox: () => void;
    /** What had focus before the menu opened: it gets it back when the box closes. */
    opener: null | PageBoxOpener;
}

/**
 * "Fix album match…": tell lb-bot which MusicBrainz release this owned album is
 * (I-022). The album page's "more" button opens this same menu, so this one item
 * is both entry points of the contract. It opens the box in the album page, going
 * there first from a list or a grid, as "Find missing tracks" does.
 *
 * Renders nothing unless the hub advertises the write route and no answer has said
 * this lb-bot is older - the same fail-soft contract as the rest of the lb-bot
 * surface - and only on a Navidrome library, whose album ids lb-bot speaks.
 */
export const FixAlbumMatchAction = ({ album, onOpenBox, opener }: FixAlbumMatchActionProps) => {
    const navigate = useNavigate();
    const controls = useAlbumOverrideControls();

    if (!album || !controls || album._serverType !== ServerType.NAVIDROME) return null;

    const open = () => {
        const page = generatePath(AppRoute.LIBRARY_ALBUMS_DETAIL, { albumId: album.id });
        onOpenBox();
        openAlbumMatch(album.id, opener);
        if (currentRoutePath() !== page) navigate(page);
    };

    return (
        <ContextMenu.Item leftIcon="edit" onSelect={open}>
            Fix album match…
        </ContextMenu.Item>
    );
};
