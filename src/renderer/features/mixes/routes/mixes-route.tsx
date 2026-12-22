import { Suspense, useState } from 'react';
import { useTranslation } from 'react-i18next';

import styles from './mixes-route.module.css';

import { allows } from '/@/renderer/features/hub/utils/hub-roles';
import { BuiltSongs } from '/@/renderer/features/mixes/components/built-songs';
import { GeneratedArtwork, MixArtwork } from '/@/renderer/features/mixes/components/mix-artwork';
import { NewMixBox } from '/@/renderer/features/mixes/components/new-mix-box';
import { useMixSample } from '/@/renderer/features/mixes/hooks/use-mix-sample';
import { useMixActions, usePlayMix } from '/@/renderer/features/mixes/hooks/use-mixes';
import { isPrimaryOnlyMix, mixLine, yourMixLine } from '/@/renderer/features/mixes/mix-recipe';
import { openerOf, useCloseWithPage, usePageBoxOpen } from '/@/renderer/features/page-box/page-box';
import { pageBoxes, pageBoxKey } from '/@/renderer/features/page-box/page-boxes';
import { usePlayer } from '/@/renderer/features/player/context/player-context';
import { playYourMix } from '/@/renderer/features/player/station/station-client';
import { characterLabel } from '/@/renderer/features/player/station/station-logic';
import {
    useStationCatalog,
    useStationMode,
} from '/@/renderer/features/player/station/station-store';
import { ForkListPage } from '/@/renderer/features/shared/components/fork-list-page';
import { PageErrorBoundary } from '/@/renderer/features/shared/components/page-error-boundary';
import {
    type RowMenuItem,
    UnfoldingRow,
} from '/@/renderer/features/shared/components/unfolding-row';
import {
    isKnownMixKind,
    Mix,
    useCurrentServerId,
    useHubConnected,
    useMixes,
} from '/@/renderer/store';
import { useHubRoles } from '/@/renderer/store/hub.store';
import { useStationSettings } from '/@/renderer/store/settings.store';
import { Button } from '/@/shared/components/button/button';
import { Spinner } from '/@/shared/components/spinner/spinner';
import { Stack } from '/@/shared/components/stack/stack';
import { Text } from '/@/shared/components/text/text';
import { toast } from '/@/shared/components/toast/toast';
import { StationCharacterId } from '/@/shared/types/station-types';

/**
 * navi-connect: "Mixed for You" — the recipes, not the results.
 *
 * The name avoids both words this stack has already spent. "Station" is
 * Subsonic internet radio in Worbus for Android (`Screen.RadioList`) and in Worbus for desktop's
 * create/edit-station forms; "radio" is the ephemeral similarity mix
 * (`RadioManager.startRadio`, `SavedQueueSource.RADIO`); and Navidrome's own
 * "Instant Mix" is ephemeral too — which is precisely what these are not. In
 * code the noun is `mix`.
 *
 * Every card here plays something **different** each time. That is the single
 * behaviour separating this page from `/saved-queues` next door, and the one a
 * frozen tracklist would also appear to pass on first use.
 */

/** A recipe from a newer client. Named, not hidden - the row is still worth
 *  renaming and deleting, and saying which kind is what makes "update the app"
 *  actionable rather than mysterious. */
const kindLine = (mix: Mix, words: (id: StationCharacterId) => string): string =>
    mixLine(mix, words) ?? `Unknown kind · ${mix.kind}`;

const MixRow = ({ mix }: { mix: Mix }) => {
    const { t } = useTranslation();
    const catalog = useStationCatalog();
    const words = (id: StationCharacterId) => characterLabel(catalog, id);
    const { deleteMix, renameMix } = useMixActions();
    const { play, playingId } = usePlayMix();
    const sample = useMixSample(mix);
    const [open, setOpen] = useState(false);
    const [renaming, setRenaming] = useState(false);
    const playable = isKnownMixKind(mix.kind);
    const busy = playingId === mix.id || (open && sample.building);
    const shown = open && sample.run && sample.run.songs.length > 0 ? sample.run : null;

    const fold = () => {
        setOpen(false);
        // A build still on its way is not waited for. What is there folds with the row.
        if (sample.building) sample.forget();
    };
    const unfold = () => {
        sample.forget();
        setOpen(true);
        void sample.build();
    };
    // While its songs are shown the row plays those; otherwise a new set, as always.
    const press = () => {
        if (!shown) {
            void play(mix);
            return;
        }
        fold();
        sample.playGenerated(mix, shown);
    };

    const menu: RowMenuItem[] = [
        { disabled: !playable, label: t('naviConnect.mixes.play'), onSelect: press },
        { label: t('common.rename'), onSelect: () => setRenaming(true), takesFocus: true },
        { label: t('naviConnect.mixes.delete'), onSelect: () => deleteMix(mix.id) },
    ];

    return (
        <UnfoldingRow
            // The same renderer the Discover tile uses, so the two cannot come to disagree about
            // what a mix with no cover looks like.
            art={(className) => <MixArtwork className={className} mix={mix} />}
            disabled={busy || !playable}
            lines={[
                `${kindLine(mix, words)} · ${mix.count} tracks`,
                // Said plainly on every row, because it is the property that distinguishes this
                // page from Saved Queues and it is not otherwise visible until the second play.
                !playable
                    ? 'Made with a newer version of navi-connect - this build cannot build it'
                    : busy
                      ? 'Building…'
                      : shown
                        ? t('naviConnect.mixPreview.playsShown')
                        : t('naviConnect.mixPreview.rebuiltEachTime'),
            ]}
            menu={menu}
            onFold={fold}
            onPress={press}
            onUnfold={unfold}
            open={open}
            rename={
                renaming
                    ? {
                          initial: mix.name,
                          label: t('naviConnect.mixes.renameMix'),
                          onCancel: () => setRenaming(false),
                          onSubmit: (name) => {
                              // Not connected: said in a toast, and the typed name stays.
                              if (name === mix.name || renameMix(mix.id, name)) setRenaming(false);
                          },
                      }
                    : null
            }
            songs={{
                canOpen: playable,
                label: t('page.savedQueues.showSongs', { name: mix.name }),
                open,
            }}
            title={mix.name}
        >
            <BuiltSongs
                building={sample.building}
                note={t(
                    sample.building
                        ? 'naviConnect.mixPreview.building'
                        : 'naviConnect.mixPreview.sampleNote',
                    { name: mix.name },
                )}
                onAgain={() => void sample.build()}
                onPlay={press}
                problem={
                    !sample.building &&
                    (sample.failed !== null || sample.run?.songs.length === 0) && (
                        <Text isMuted role="alert" size="sm">
                            {t(
                                sample.failed !== null
                                    ? 'naviConnect.mixPreview.failed'
                                    : 'naviConnect.mixPreview.empty',
                                { message: sample.failed, name: mix.name },
                            )}
                        </Text>
                    )
                }
                round={sample.round}
                songs={sample.run?.songs ?? null}
            />
        </UnfoldingRow>
    );
};

/**
 * "Your mix" (I-040, B-149): the hub's seedless station, from what its Navidrome user plays most,
 * as the page's first entry whenever the station engine is there (it is what builds it). Drawn
 * like a mix but not a stored recipe, so it has no menu: there is nothing to rename or delete. A
 * tap plays it in the character autoplay uses.
 */
const YourMixRow = () => {
    const { t } = useTranslation();
    const player = usePlayer();
    const serverId = useCurrentServerId();
    const catalog = useStationCatalog();
    // The character a tap plays it in: the one autoplay uses.
    const preferred = useStationSettings()?.character ?? 'balanced';
    const [busy, setBusy] = useState(false);

    return (
        <div className={styles.row}>
            <button
                className={styles.rowMain}
                disabled={busy || !serverId}
                onClick={async () => {
                    setBusy(true);
                    try {
                        const started = await playYourMix({
                            player,
                            serverId,
                            sessionName: t('naviConnect.station.yourMix'),
                        });
                        if (!started) {
                            toast.error({ message: t('naviConnect.mixes.yourMix_failed') });
                        }
                    } finally {
                        setBusy(false);
                    }
                }}
                type="button"
            >
                <GeneratedArtwork className={styles.art} glyph="user" hueKey="your-mix" />
                <div className={styles.meta}>
                    <Text lineClamp={1} size="md" weight={600}>
                        {t('naviConnect.mixes.yourMix')}
                    </Text>
                    <Text isMuted lineClamp={1} size="sm">
                        {yourMixLine(characterLabel(catalog, preferred))}
                    </Text>
                    <Text isMuted lineClamp={1} size="xs">
                        {busy ? 'Building…' : 'Rebuilt fresh each time you play it'}
                    </Text>
                </div>
            </button>
        </div>
    );
};

const NEW_MIX = pageBoxKey('newMix', 'page');

const MixesRoute = () => {
    // Worbus P2: Your mix and the fingerprint read the primary user's listening, so for anyone
    // else they are neither offered nor listed.
    const yourMixAllowed = allows(useHubRoles(), 'yourMix');
    const mixes = useMixes().filter((mix) => yourMixAllowed || !isPrimaryOnlyMix(mix));
    const connected = useHubConnected();
    // A dropped connection takes the recipes away. The rows wait for it out of sight, so what was
    // unfolded in one or half typed is there again with them.
    const [held, setHeld] = useState(mixes);
    const same = held.length === mixes.length && held.every((mix, i) => mix === mixes[i]);
    if (connected && !same) setHeld(mixes);
    const rows = connected ? mixes : held;
    const stations = useStationMode() === 'stations';
    const { saveMix } = useMixActions();
    const { t } = useTranslation();

    const creating = usePageBoxOpen(NEW_MIX);
    useCloseWithPage(NEW_MIX);

    return (
        <ForkListPage
            actions={
                <Button
                    aria-expanded={creating}
                    data-new-mix=""
                    disabled={!connected && !creating}
                    onClick={(event) =>
                        creating
                            ? pageBoxes.close(NEW_MIX)
                            : pageBoxes.open(NEW_MIX, openerOf(event.currentTarget))
                    }
                    variant="filled"
                >
                    {t('naviConnect.mixes.new')}
                </Button>
            }
            count={connected ? mixes.length : undefined}
            title={t('naviConnect.mixes.title')}
        >
            <div>
                <NewMixBox
                    boxKey={NEW_MIX}
                    connected={connected}
                    onSave={(mix) => {
                        // Not saved: said in a toast, and what was chosen stays.
                        if (saveMix(mix)) pageBoxes.close(NEW_MIX);
                    }}
                />
                <Stack gap="sm">
                    {stations && yourMixAllowed && <YourMixRow />}
                    {/* Not an error, and not a retry: the recipes live on the
                        hub, so with no hub there is nothing to show and
                        nothing this page could do about it. */}
                    {!connected && <Text isMuted>{t('naviConnect.mixes.noHub')}</Text>}
                    {connected && mixes.length === 0 && (
                        <Text isMuted>{t('naviConnect.mixes.empty')}</Text>
                    )}
                    {rows.map((mix) => (
                        <div hidden={!connected} key={mix.id}>
                            <MixRow mix={mix} />
                        </div>
                    ))}
                </Stack>
            </div>
        </ForkListPage>
    );
};

const MixesRouteWithBoundary = () => (
    <PageErrorBoundary>
        <Suspense fallback={<Spinner container />}>
            <MixesRoute />
        </Suspense>
    </PageErrorBoundary>
);

export default MixesRouteWithBoundary;
