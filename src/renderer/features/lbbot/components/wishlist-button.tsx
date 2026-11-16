import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { WishlistControl } from '/@/renderer/features/discography/album-page-state';
import {
    useHubSupports,
    useLbBotWishlist,
    useWishlistActions,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { Button } from '/@/shared/components/button/button';
import { Icon } from '/@/shared/components/icon/icon';

/**
 * The wishlist control for one release-group (Call 11: there is no artist form): Add to wishlist,
 * or (non-admin asks) Ask for this album; once on the list its state shown disabled, with Remove
 * (an admin) or Withdraw (a non-admin, their own row only). `control` is `wishlistControl`'s, which
 * the page also reads for the line under it. Absent when the hub does not proxy the wishlist or the
 * list is not read yet. A refused add (`asks_limit`) leaves the list as it was, so the control
 * still asks; the toast says lb-bot's sentence.
 */
export const WishlistButton = ({
    artist,
    control,
    rgid,
    title,
}: {
    artist: string;
    control: WishlistControl;
    rgid: string;
    title: string;
}) => {
    const { t } = useTranslation();
    const supported = useHubSupports('GET /lb/wishlist');
    const wishlist = useLbBotWishlist();
    const { add, remove } = useWishlistActions();
    const [busy, setBusy] = useState(false);
    if (!supported || !rgid || !wishlist.data) return null;
    const act = async (action: () => Promise<boolean>) => {
        setBusy(true);
        await action();
        setBusy(false);
    };
    if (control.action === 'add' || control.action === 'ask') {
        return (
            <Button
                data-wishlist-add={control.action}
                leftSection={<Icon icon="add" />}
                loading={busy}
                onClick={() => void act(() => add({ artist, rgid, title }))}
                variant="default"
            >
                {t(control.label)}
            </Button>
        );
    }
    return (
        <>
            <Button
                data-wishlist-on=""
                disabled
                // A declined ask is a state, not a done thing: no tick on it.
                leftSection={
                    control.label.endsWith('.declined') ? undefined : <Icon icon="check" />
                }
                variant="default"
            >
                {t(control.label)}
            </Button>
            {control.actionLabel && (
                <Button
                    data-wishlist-remove={control.action ?? ''}
                    loading={busy}
                    onClick={() => void act(() => remove(rgid))}
                    variant="subtle"
                >
                    {t(control.actionLabel)}
                </Button>
            )}
        </>
    );
};
