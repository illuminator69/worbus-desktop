import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';

import styles from './lbbot-downloads-route.module.css';
import own from './lbbot-follows-route.module.css';

import { ItemImage } from '/@/renderer/components/item-image/item-image';
import {
    useFollowActions,
    useFollowsSupported,
    useLbBotAvailable,
    useLbBotFollows,
    useLbBotWishlist,
    useOpenLbBotArtist,
} from '/@/renderer/features/lbbot/hooks/use-lbbot';
import { useServerAway } from '/@/renderer/features/lbbot/hooks/use-server-away';
import { externalAlbumPathFor } from '/@/renderer/features/lbbot/utils/external-paths';
import {
    FOLLOW_STOP,
    followLastLine,
    followReleaseWords,
    followRowAutoLine,
    followsKept,
    followsShown,
    followsStatusLine,
    followTypesWords,
} from '/@/renderer/features/lbbot/utils/follows';
import { ArtistPhoto } from '/@/renderer/features/photos/components/artist-photo';
import { ForkListPage } from '/@/renderer/features/shared/components/fork-list-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import { formatDateRelative } from '/@/renderer/utils/format';
import { Button } from '/@/shared/components/button/button';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Stack } from '/@/shared/components/stack/stack';
import { TextTitle } from '/@/shared/components/text-title/text-title';
import { Text } from '/@/shared/components/text/text';
import { LibraryItem } from '/@/shared/types/domain-types';
import { LbBotFollow } from '/@/shared/types/lbbot-types';

/**
 * Follow an artist (I-007): the artists you follow and what lb-bot's watcher recorded for them
 * (`GET /lb/follows`, the caller's own). Reached from Fresh's "Following (N)" link.
 *
 * An unfollowed row stays where it was, dimmed, with "Follow again", until the page is left
 * (keep your place); "Follow again" restores its types and its switch.
 */

const relative = (seconds: number) => formatDateRelative(new Date(seconds * 1000).toISOString());
const clock = (seconds: number) =>
    new Date(seconds * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

// The kept rows live here, not in the page's state: a window resize across the layout breakpoint
// remounts the page (B-566). They go when the page is left (a timer after the last unmount).
const keptRows = followsKept<{ follow: LbBotFollow; index: number }>((fn) => {
    const id = window.setTimeout(fn, 0);
    return () => window.clearTimeout(id);
});

const LbBotFollowsPage = () => {
    const supported = useFollowsSupported();
    const available = useLbBotAvailable();
    const away = useServerAway();
    const follows = useLbBotFollows();
    const wishlist = useLbBotWishlist();
    const { unfollow, update } = useFollowActions();
    const artistLink = useOpenLbBotArtist();
    // Every artist acted on during this visit, at its place then (review I2, Ruling 14): a row
    // unfollowed, or followed again, keeps that place until the page is left.
    const [acted, setActedState] = useState(() => keptRows.get());
    useEffect(() => {
        keptRows.hold();
        return () => keptRows.release();
    }, []);
    const setActed = useCallback(
        (change: (map: typeof acted) => typeof acted) =>
            setActedState((map) => {
                const next = change(map);
                keptRows.set(next);
                return next;
            }),
        [],
    );
    const [busy, setBusy] = useState<null | string>(null);

    const data = follows.data;
    const rows = useMemo(() => followsShown(data?.follows ?? [], acted), [data, acted]);
    // A non-admin's automatic add is an ask (Ruling 1): the wishlist row says which.
    const wishlistStates = useMemo(
        () => new Map((wishlist.data?.entries ?? []).map((e) => [e.rgid, e.state])),
        [wishlist.data],
    );

    const onUnfollow = useCallback(
        async (follow: LbBotFollow, index: number) => {
            setBusy(follow.mbid);
            const ok = await unfollow(follow.mbid);
            setBusy(null);
            if (ok) {
                setActed((map) =>
                    map.has(follow.mbid) ? map : new Map(map).set(follow.mbid, { follow, index }),
                );
            }
        },
        [setActed, unfollow],
    );

    const onFollowAgain = useCallback(
        async (follow: LbBotFollow) => {
            setBusy(follow.mbid);
            await update(follow.mbid, {
                auto: follow.auto,
                name: follow.name,
                types: follow.types,
            });
            setBusy(null);
        },
        [update],
    );

    const status = data ? followsStatusLine(data, { clock, relative }) : '';

    return (
        <ForkListPage
            count={data ? data.follows.length : follows.isLoading ? null : undefined}
            countLoading={follows.isLoading}
            title="Following"
        >
            {/* Ruling 12: reached on a server without follows (a deep link, Back); both apps. */}
            {(available ? !supported : !data) && (
                <Text isMuted>
                    {available
                        ? 'This Worbus Server cannot follow artists yet.'
                        : away && `${away}.`}
                </Text>
            )}
            {(available ? supported && follows.isLoading : !data && away === null) && (
                <Spinner container />
            )}
            {status && (
                <Text isMuted size="sm">
                    {status}
                </Text>
            )}
            {data && !data.autoAddOn && (
                <Text isMuted size="sm">
                    {FOLLOW_STOP}
                </Text>
            )}
            {data && rows.length === 0 && (
                <Text isMuted>Follow an artist from its page to see their new releases here.</Text>
            )}

            {rows.length > 0 && (
                <Stack gap="xs">
                    {rows.map(({ follow, gone: isGone }, index) => {
                        const artistRow = {
                            artistId: follow.artistId,
                            mbid: follow.mbid,
                            name: follow.name,
                            owned: !!follow.artistId,
                        };
                        return (
                            <div
                                aria-disabled={isGone || undefined}
                                className={styles.row}
                                data-follow={isGone ? 'gone' : 'following'}
                                key={follow.mbid}
                                style={isGone ? { opacity: 0.5 } : undefined}
                            >
                                {/* Review M10: one button, so the row opens from the keyboard too. */}
                                <button
                                    className={own.open}
                                    onClick={() => artistLink.open(artistRow)}
                                    type="button"
                                >
                                    <ArtistPhoto
                                        className={styles.image}
                                        containerClassName={`${styles.cover} ${own.avatar}`}
                                        imageId={follow.artistId || null}
                                        name={follow.name}
                                        owned={!!follow.artistId}
                                        type="table"
                                    />
                                    <Stack className={styles.body} gap="0.15rem">
                                        <Text isNoSelect lineClamp={1}>
                                            {follow.name || follow.mbid}
                                        </Text>
                                        <Text isMuted size="sm">
                                            {[
                                                followTypesWords(follow.types),
                                                followRowAutoLine(
                                                    follow.auto,
                                                    data?.autoAddOn !== false,
                                                ),
                                            ]
                                                .filter(Boolean)
                                                .join(' · ')}
                                        </Text>
                                        <Text isMuted lineClamp={1} size="sm">
                                            {followLastLine(follow.last)}
                                        </Text>
                                    </Stack>
                                </button>
                                <Button
                                    disabled={busy === follow.mbid}
                                    onClick={() =>
                                        void (isGone
                                            ? onFollowAgain(follow)
                                            : onUnfollow(follow, index))
                                    }
                                    variant="subtle"
                                >
                                    {isGone ? 'Follow again' : 'Unfollow'}
                                </Button>
                            </div>
                        );
                    })}
                </Stack>
            )}

            {data && data.releases.length > 0 && (
                <Stack gap="xs">
                    <TextTitle fw={700} order={3}>
                        Recent releases
                    </TextTitle>
                    {data.releases.map((release) => {
                        const { note, words } = followReleaseWords(
                            release,
                            wishlistStates.get(release.rgid),
                        );
                        return (
                            <Link
                                className={`${styles.row} ${own.link}`}
                                data-follow-release={release.state}
                                key={`${release.artistMbid}-${release.rgid}`}
                                to={externalAlbumPathFor({
                                    artist: release.artist,
                                    artistMbid: release.artistMbid,
                                    rgid: release.rgid,
                                    title: release.title,
                                    type: release.type,
                                    year: release.releaseDate.slice(0, 4),
                                })}
                            >
                                <ItemImage
                                    className={styles.image}
                                    containerClassName={styles.cover}
                                    itemType={LibraryItem.ALBUM}
                                    src={release.coverUrl || undefined}
                                    type="table"
                                />
                                <Stack className={styles.body} gap="0.15rem">
                                    <Text isNoSelect lineClamp={1}>
                                        {release.title}
                                    </Text>
                                    <Text isMuted size="sm">
                                        {[release.artist, release.releaseDate, release.type]
                                            .filter(Boolean)
                                            .join(' · ')}
                                    </Text>
                                    <Text size="sm">{words}</Text>
                                    {note && (
                                        <Text isMuted size="sm">
                                            {note}
                                        </Text>
                                    )}
                                </Stack>
                            </Link>
                        );
                    })}
                </Stack>
            )}
        </ForkListPage>
    );
};

const LbBotFollowsRoute = () => (
    <PageErrorBoundary>
        <Suspense fallback={<Spinner container />}>
            <LbBotFollowsPage />
        </Suspense>
    </PageErrorBoundary>
);

export default LbBotFollowsRoute;
