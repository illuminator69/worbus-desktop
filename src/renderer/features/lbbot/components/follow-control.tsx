import { useState } from 'react';

import styles from './follow-control.module.css';

import {
    useFollowActions,
    useFollowsSupported,
    useLbBotAvailable,
    useLbBotFollows,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';
import {
    FOLLOW_LABELS,
    FOLLOW_STOP,
    FOLLOW_SWITCH,
    followControlSlot,
    followSwitchLine,
    followToggleType,
} from '/@/renderer/features/lbbot/utils/follows';
import { type HeroAction } from '/@/renderer/features/shared/components/hero-actions';
import { Button } from '/@/shared/components/button/button';
import { Checkbox } from '/@/shared/components/checkbox/checkbox';
import { DropdownMenu } from '/@/shared/components/dropdown-menu/dropdown-menu';
import { Switch } from '/@/shared/components/switch/switch';
import { Text } from '/@/shared/components/text/text';
import { LbBotFollow, LbBotFollows, LbBotFollowType } from '/@/shared/types/lbbot-types';

/**
 * Follow an artist (I-007): the artist pages' Follow control. "Follow" follows at once with
 * the server's defaults (Albums and EPs, not adding by itself); "Following" opens a menu with the
 * types, the switch and its line (by `autoMeans`; off with the server-stop sentence while
 * `autoAddOn` is false) and Unfollow.
 *
 * It never moves the row: its place is kept (unseen) while the follows read is out, the button
 * keeps the longer label's width, and a click shows the new label at once (back on a refusal).
 * No control where the hub or lb-bot cannot follow, or the artist has no MusicBrainz id.
 */

const TYPE_LABELS: [LbBotFollowType, string][] = [
    ['Album', 'Albums'],
    ['EP', 'EPs'],
    ['Single', 'Singles'],
];

const FollowMenu = ({
    data,
    follow,
    onUnfollow,
    onUpdate,
}: {
    data: LbBotFollows;
    follow: LbBotFollow;
    onUnfollow: () => void;
    onUpdate: (patch: { auto?: boolean; types?: LbBotFollowType[] }) => void;
}) => (
    <>
        <div className={styles.menu}>
            {TYPE_LABELS.map(([type, label]) => (
                <Checkbox
                    checked={follow.types.includes(type)}
                    // The last type cannot be taken away (lb-bot refuses none).
                    disabled={follow.types.length === 1 && follow.types[0] === type}
                    key={type}
                    label={label}
                    onChange={() => onUpdate({ types: followToggleType(follow.types, type) })}
                />
            ))}
            <Switch
                checked={follow.auto && data.autoAddOn}
                description={data.autoAddOn ? followSwitchLine(data.autoMeans) : undefined}
                disabled={!data.autoAddOn}
                label={FOLLOW_SWITCH}
                onChange={(event) => onUpdate({ auto: event.currentTarget.checked })}
            />
            {!data.autoAddOn && (
                <Text isMuted size="sm">
                    {FOLLOW_STOP}
                </Text>
            )}
        </div>
        <DropdownMenu.Divider />
        <DropdownMenu.Item onClick={onUnfollow}>Unfollow</DropdownMenu.Item>
    </>
);

/** The control's state and actions for one artist; `slot` is `followControlSlot`'s. */
const useFollowControl = (mbid: null | string | undefined, name: string) => {
    const supported = useFollowsSupported();
    const available = useLbBotAvailable();
    const follows = useLbBotFollows();
    const { data } = follows;
    const { follow, unfollow, update } = useFollowActions();
    const key = (mbid ?? '').toLowerCase();
    const current = data?.follows.find((f) => f.mbid === key);
    // The label a click asked for, shown until the write's answer (or its refusal) lands.
    const [asked, setAsked] = useState<boolean | null>(null);
    const following = asked ?? !!current;
    // Review I1: reserved only while a read is in flight; no answer and none coming is absent.
    const slot = followControlSlot({
        available,
        data,
        fetching: follows.fetchStatus === 'fetching',
        mbid: key,
        supported,
    });

    const onFollow = async () => {
        if (!key) return;
        setAsked(true);
        await follow(key, name);
        setAsked(null);
    };

    const menu =
        data && current ? (
            <FollowMenu
                data={data}
                follow={current}
                onUnfollow={() => {
                    setAsked(false);
                    void unfollow(key).finally(() => setAsked(null));
                }}
                onUpdate={(patch) => void update(key, patch)}
            />
        ) : null;

    return { following, menu, onFollow, slot };
};

/** The owned artist page's Follow, as one of its hero actions; null where there is none. */
export const useFollowHeroAction = ({
    mbid,
    name,
}: {
    mbid: null | string | undefined;
    name: string;
}): HeroAction | null => {
    const { following, menu, onFollow, slot } = useFollowControl(mbid, name);
    if (slot === 'absent') return null;
    return {
        icon: following ? 'check' : 'user',
        key: 'follow',
        label: following ? FOLLOW_LABELS.following : FOLLOW_LABELS.follow,
        // "Following" opens its menu; "Follow" follows at once. Always set (null: nothing to open),
        // so both states sit under one wrapper and the button keeps focus (review M1).
        menu: following && menu ? menu : null,
        onClick: following ? undefined : () => void onFollow(),
        reserved: slot === 'reserved',
        sizer: FOLLOW_LABELS.following,
        variant: following ? 'filled' : 'outline',
    };
};

/** A label that keeps the width of `sizer` (the longest it can read), so a change moves nothing. */
export const SizedLabel = ({ label, sizer }: { label: string; sizer: string }) => (
    <span className={styles.sized}>
        <span>{label}</span>
        <span aria-hidden="true" className={styles.sizer}>
            {sizer}
        </span>
    </span>
);

/** The not-owned artist page's Follow, beside "Get this artist". */
export const FollowButton = ({ mbid, name }: { mbid: string; name: string }) => {
    const { following, menu, onFollow, slot } = useFollowControl(mbid, name);
    const [opened, setOpened] = useState(false);
    if (slot === 'absent') return null;
    const reserved = slot === 'reserved';
    const openable = following && !!menu;
    // One wrapper in both states (review M1): the menu opens only while there is one to open.
    return (
        <DropdownMenu
            onChange={(open) => setOpened(open && openable)}
            opened={opened && openable}
            position="bottom-start"
        >
            <DropdownMenu.Target>
                <Button
                    aria-hidden={reserved || undefined}
                    data-follow={following ? 'following' : 'follow'}
                    disabled={reserved}
                    onClick={following ? undefined : () => void onFollow()}
                    size="compact-sm"
                    style={reserved ? { visibility: 'hidden' } : undefined}
                    tabIndex={reserved ? -1 : undefined}
                    variant={following ? 'filled' : 'default'}
                >
                    <SizedLabel
                        label={following ? FOLLOW_LABELS.following : FOLLOW_LABELS.follow}
                        sizer={FOLLOW_LABELS.following}
                    />
                </Button>
            </DropdownMenu.Target>
            <DropdownMenu.Dropdown>{menu}</DropdownMenu.Dropdown>
        </DropdownMenu>
    );
};
