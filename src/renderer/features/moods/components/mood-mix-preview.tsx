import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { BuiltSongs } from '/@/renderer/features/mixes/components/built-songs';
import { drawMoodMix, usePlayDrawn } from '/@/renderer/features/moods/use-mood-mix';
import { Stack } from '/@/shared/components/stack/stack';
import { Text } from '/@/shared/components/text/text';
import { Song } from '/@/shared/types/domain-types';
import { MoodEntry, MoodVariant } from '/@/shared/types/mood-types';

type Draw = { songs: Song[]; state: 'empty' | 'ready' | 'short' | 'unavailable' };

const length = (songs: Song[]): string => {
    const minutes = Math.round(songs.reduce((sum, s) => sum + (s.duration ?? 0), 0) / 60000);
    const h = Math.floor(minutes / 60);
    return h > 0 ? `${h} h ${minutes % 60} min` : `${minutes} min`;
};

/**
 * A tile's mix before it plays: one draw, shown as the list that will play. "Play these" plays
 * exactly these rows; Build again draws again. Closing the box aborts a draw in flight (no toast).
 */
export const MoodMixPreview = ({
    mood,
    onClose,
    serverId,
    variant,
}: {
    mood: MoodEntry;
    onClose: () => void;
    serverId: null | string;
    variant: MoodVariant;
}) => {
    const { t } = useTranslation();
    const playDrawn = usePlayDrawn();
    const [draw, setDraw] = useState<Draw | null>(null);
    const [building, setBuilding] = useState(true);
    const [failed, setFailed] = useState(false);
    const [round, setRound] = useState(0);
    const controller = useRef<AbortController | null>(null);

    const run = useCallback(() => {
        controller.current?.abort();
        const abort = new AbortController();
        controller.current = abort;
        // What is shown stays until the next set is there.
        setBuilding(true);
        setFailed(false);
        const land = (result: Draw) => {
            setBuilding(false);
            // Not answered: what was there stays, and can still be played.
            if (result.state === 'unavailable') {
                setFailed(true);
                return;
            }
            setDraw(result);
            setRound((now) => now + 1);
        };
        if (!serverId) {
            land({ songs: [], state: 'unavailable' });
            return;
        }
        drawMoodMix({
            depth: mood.depth,
            maxSeconds: mood.maxSeconds,
            mood: mood.id,
            serverId,
            signal: abort.signal,
            variant: variant.id,
        }).then(
            (result) => {
                if (!abort.signal.aborted) land(result);
            },
            () => {
                // Aborted (the box closed or another draw was started): nothing to show.
            },
        );
    }, [mood.depth, mood.id, mood.maxSeconds, serverId, variant.id]);

    useEffect(() => {
        run();
        return () => controller.current?.abort();
    }, [run]);

    const problem = building
        ? null
        : failed
          ? 'unavailable'
          : draw?.state === 'empty'
            ? 'empty'
            : null;

    return (
        <BuiltSongs
            building={building}
            note={
                building || !draw
                    ? t('naviConnect.moods.building', { title: variant.title })
                    : draw.state === 'short'
                      ? t('naviConnect.moods.short', { count: draw.songs.length })
                      : t('naviConnect.moods.previewHeader', {
                            count: draw.songs.length,
                            length: length(draw.songs),
                            mood: mood.label,
                        })
            }
            onAgain={run}
            onPlay={() => {
                if (!draw) return;
                // Close first: playing may open the app's "Discard the current queue?" question.
                onClose();
                playDrawn(draw.songs, variant.title);
            }}
            problem={
                problem && (
                    <Stack data-mood-preview={problem} gap={2} role="alert">
                        <Text fw={problem === 'unavailable' ? 600 : undefined} size="sm">
                            {t(`naviConnect.moods.${problem}`)}
                        </Text>
                        {problem === 'unavailable' && (
                            <Text isMuted size="sm">
                                {t('naviConnect.moods.unavailableBody')}
                            </Text>
                        )}
                    </Stack>
                )
            }
            round={round}
            songs={draw?.songs ?? null}
        />
    );
};
