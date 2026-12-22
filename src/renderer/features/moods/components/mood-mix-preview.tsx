import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { BuiltSongs } from '/@/renderer/features/mixes/components/built-songs';
import { drawMoodMix, usePlayDrawn } from '/@/renderer/features/moods/use-mood-mix';
import { Button } from '/@/shared/components/button/button';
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
    const [round, setRound] = useState(0);
    const controller = useRef<AbortController | null>(null);

    const run = useCallback(() => {
        controller.current?.abort();
        const abort = new AbortController();
        controller.current = abort;
        // What is shown stays until the next set is there.
        setBuilding(true);
        const land = (result: Draw) => {
            setBuilding(false);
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

    if (draw && (draw.state === 'unavailable' || draw.state === 'empty')) {
        return (
            <Stack align="flex-start" data-mood-preview={draw.state} gap="xs">
                <Text fw={draw.state === 'unavailable' ? 600 : undefined} role="alert" size="sm">
                    {draw.state === 'unavailable'
                        ? t('naviConnect.moods.unavailable')
                        : t('naviConnect.moods.empty')}
                </Text>
                {draw.state === 'unavailable' && (
                    <Text isMuted size="sm">
                        {t('naviConnect.moods.unavailableBody')}
                    </Text>
                )}
                <Button onClick={run} size="compact-sm" variant="default">
                    {t('naviConnect.moods.retry')}
                </Button>
            </Stack>
        );
    }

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
            round={round}
            songs={draw?.songs ?? null}
        />
    );
};
