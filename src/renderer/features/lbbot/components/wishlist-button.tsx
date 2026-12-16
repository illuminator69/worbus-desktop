import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { WishlistControl } from '/@/renderer/features/discography/album-page-state';
import { confirmRemoveAsk } from '/@/renderer/features/lbbot/components/remove-ask-confirm';
import { othersAsking } from '/@/renderer/features/lbbot/components/wishlist-copy';
import {
    useHubSupports,
    useLbBotWishlist,
    useWishlistActions,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { useHubStore } from '/@/renderer/store/hub.store';
import { Button } from '/@/shared/components/button/button';
import { Icon } from '/@/shared/components/icon/icon';
import { LbBotResult, LbBotWishlistKind, LbBotWishlistWrite } from '/@/shared/types/lbbot-types';

/**
 * The wishlist control for one release-group (Call 11: there is no artist form): Add to wishlist,
 * or (non-admin asks) Ask for this album; once on the list its state shown disabled, with Remove
 * (an admin) or Withdraw (a non-admin, their own row only). `control` is `wishlistControl`'s, which
 * the page also reads for the line under it. Absent when the hub does not proxy the wishlist or the
 * list is not read yet. A refused add (`asks_limit`) leaves the list as it was, so the control
 * still asks; the toast says lb-bot's sentence.
 *
 * Gaps and clips (D2): the gaps box's non-admin ask is this control with `kind` "gaps" (its words
 * from `gapAskControl`); `onRefused` sees a refusal first (true: handled, no toast).
 */
export const WishlistButton = ({
    artist,
    control,
    kind,
    onRefused,
    rgid,
    size,
    title,
}: {
    artist: string;
    control: WishlistControl;
    kind?: LbBotWishlistKind;
    onRefused?: (result: LbBotResult<LbBotWishlistWrite>) => boolean;
    rgid: string;
    size?: 'compact-sm';
    title: string;
}) => {
    const { t } = useTranslation();
    const supported = useHubSupports('GET /lb/wishlist');
    const wishlist = useLbBotWishlist();
    const { add, remove } = useWishlistActions();
    const me = useHubStore((state) => state.user?.name ?? '');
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
                onClick={() => void act(() => add({ artist, kind, rgid, title }, onRefused))}
                size={size}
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
                // A tick only on the list: an ask or a decline is a state, not a done thing.
                leftSection={control.tick ? <Icon icon="check" /> : undefined}
                size={size}
                variant="default"
            >
                {t(control.label)}
            </Button>
            {control.actionLabel && (
                <Button
                    data-wishlist-remove={control.action ?? ''}
                    loading={busy}
                    onClick={() => {
                        // B-507: an admin's removal takes other people's asks along: ask first.
                        const others =
                            control.action === 'remove'
                                ? othersAsking(
                                      wishlist.data?.entries.find((e) => e.rgid === rgid)?.askers,
                                      me,
                                  )
                                : 0;
                        if (others === 0) {
                            void act(() => remove(rgid));
                            return;
                        }
                        confirmRemoveAsk({
                            count: others,
                            onConfirm: () => void act(() => remove(rgid)),
                            removeLabel: t('naviConnect.wishlist.remove'),
                            title,
                        });
                    }}
                    size={size}
                    variant="subtle"
                >
                    {t(control.actionLabel)}
                </Button>
            )}
        </>
    );
};
