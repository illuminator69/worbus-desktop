import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { LbModalLayout, lbModalSettings } from './lb-modal-layout';

import {
    addedSentence,
    GET_ARTIST_MAX,
    getArtistSelection,
    toggleChoice,
} from '/@/renderer/features/discography/artist-selection';
import { type DiscographyItem } from '/@/renderer/features/discography/discography-model';
import {
    useHubSupports,
    useLbBotAvailable,
    useLbBotWishlist,
    useWishlistActions,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { Button } from '/@/shared/components/button/button';
import { Checkbox } from '/@/shared/components/checkbox/checkbox';
import { Group } from '/@/shared/components/group/group';
import { closeModal, openModal } from '/@/shared/components/modal/modal';
import { Progress } from '/@/shared/components/progress/progress';
import { Stack } from '/@/shared/components/stack/stack';
import { Text } from '/@/shared/components/text/text';

/**
 * Discovery stage 2: "Get this artist". The artist's missing albums, albums first, the first
 * twenty checked and at most twenty checkable; Add puts them on the wishlist one at a time and the
 * dialog ends with one sentence (how many were added, how many failed), never a toast per album.
 */

interface GetArtistModalProps {
    artistName: string;
    /** The selection, fixed when the dialog opens: a rescan meanwhile does not move the list. */
    items: DiscographyItem[];
    modalId: string;
}

const GetArtistModal = ({ artistName, items, modalId }: GetArtistModalProps) => {
    const { t } = useTranslation();
    const { addMany } = useWishlistActions();
    const initial = useMemo(() => getArtistSelection(items).checked, [items]);
    const [checked, setChecked] = useState<Set<string>>(initial);
    const [progress, setProgress] = useState<null | { done: number; total: number }>(null);
    const [result, setResult] = useState<null | string>(null);
    const running = progress !== null && result === null;
    const firstOther = items.findIndex((item) => item.kind !== 'album');

    const add = async () => {
        const chosen = items.filter((item) => checked.has(item.key));
        setProgress({ done: 0, total: chosen.length });
        const { added, failed } = await addMany(
            chosen.map((item) => ({ artist: artistName, rgid: item.rgid, title: item.title })),
            (done, total) => setProgress({ done, total }),
        );
        setResult(addedSentence(added, failed));
    };

    const footer = (
        <Stack gap="xs">
            {running && progress && (
                <>
                    <Progress value={(100 * progress.done) / Math.max(1, progress.total)} />
                    <Text isMuted size="sm">
                        {t('naviConnect.getArtist.adding', progress)}
                    </Text>
                </>
            )}
            {result && (
                <Text data-get-artist-result="" size="sm">
                    {result}
                </Text>
            )}
            <Group justify="space-between">
                <Text isMuted size="sm">
                    {t('naviConnect.getArtist.chosen', {
                        count: checked.size,
                        max: GET_ARTIST_MAX,
                    })}
                </Text>
                <Group gap="xs">
                    <Button onClick={() => closeModal(modalId)} variant="subtle">
                        {t('common.close', { defaultValue: 'Close' })}
                    </Button>
                    {result === null && (
                        <Button
                            data-get-artist-add=""
                            disabled={checked.size === 0}
                            loading={running}
                            onClick={() => void add()}
                            variant="filled"
                        >
                            {t('naviConnect.getArtist.add', { count: checked.size })}
                        </Button>
                    )}
                </Group>
            </Group>
        </Stack>
    );

    return (
        <LbModalLayout
            footer={footer}
            header={<Text size="sm">{t('naviConnect.getArtist.explain')}</Text>}
        >
            <Stack gap="xs">
                {items.map((item, index) => {
                    const on = checked.has(item.key);
                    return (
                        <div key={item.key}>
                            {index === 0 && item.kind === 'album' && (
                                <Text fw={600} size="sm">
                                    {t('naviConnect.discography.kind.album')}
                                </Text>
                            )}
                            {index === firstOther && (
                                <Text fw={600} mt="sm" size="sm">
                                    {t('naviConnect.getArtist.other')}
                                </Text>
                            )}
                            <Checkbox
                                checked={on}
                                data-get-artist-item={item.rgid}
                                description={item.year ? String(item.year) : undefined}
                                // At most twenty: a box left unchecked waits for a place.
                                disabled={
                                    running ||
                                    result !== null ||
                                    (!on && checked.size >= GET_ARTIST_MAX)
                                }
                                label={item.title}
                                mt="xs"
                                onChange={() => setChecked((prev) => toggleChoice(prev, item.key))}
                            />
                        </div>
                    );
                })}
            </Stack>
        </LbModalLayout>
    );
};

/**
 * The page's button: shown when the hub proxies the wishlist, lb-bot answers it, and the artist has
 * missing albums not already on it. Absent otherwise, as `WishlistButton` is.
 */
export const useGetArtist = (artistName: string, items: DiscographyItem[]) => {
    const { t } = useTranslation();
    const available = useLbBotAvailable();
    const supported = useHubSupports('GET /lb/wishlist');
    const wishlist = useLbBotWishlist().data;
    const offered = useMemo(() => {
        if (!wishlist) return [];
        return getArtistSelection(
            items,
            GET_ARTIST_MAX,
            new Set(wishlist.entries.map((e) => e.rgid)),
        ).items;
    }, [items, wishlist]);
    const shown = available && supported && !!wishlist && offered.length > 0;
    const open = () => {
        const modalId = `get-artist-${artistName}`;
        openModal({
            ...lbModalSettings(
                t('naviConnect.getArtist.title', { name: artistName }),
                <GetArtistModal artistName={artistName} items={offered} modalId={modalId} />,
                'lg',
            ),
            modalId,
        });
    };
    return { open, shown };
};

export const GetArtistButton = ({
    artistName,
    items,
}: {
    artistName: string;
    items: DiscographyItem[];
}) => {
    const { t } = useTranslation();
    const { open, shown } = useGetArtist(artistName, items);
    if (!shown) return null;
    return (
        <Button data-get-artist="" onClick={open} size="compact-sm" variant="default">
            {t('naviConnect.getArtist.button')}
        </Button>
    );
};
