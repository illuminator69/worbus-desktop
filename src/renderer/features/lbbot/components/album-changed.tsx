import { FailedLine, JobFailures } from '/@/renderer/features/lbbot/components/job-failures';
import { type AlbumChange } from '/@/renderer/features/lbbot/hooks/use-album-change';
import {
    isRunning,
    releaseUnchanged,
    rowStatusWords,
} from '/@/renderer/features/lbbot/utils/album-override';
import { Button } from '/@/shared/components/button/button';
import { Group } from '/@/shared/components/group/group';
import { Stack } from '/@/shared/components/stack/stack';
import { Text } from '/@/shared/components/text/text';

const when = (epochSeconds: number): string =>
    epochSeconds > 0 ? new Date(epochSeconds * 1000).toLocaleString() : '';

/** Takes back everything lb-bot changed on the album: it keeps one change per album. */
export const UndoButton = ({ change }: { change: AlbumChange }) => {
    const override = change.state?.override;
    if (!override) return null;
    return (
        <Button
            disabled={change.busy || change.stateQuery.isFetching || isRunning(override.state)}
            onClick={() => void change.undo(override)}
            size="compact-sm"
            variant="default"
        >
            Undo
        </Button>
    );
};

/** An undo lb-bot refused, beside the button that asked. */
export const UndoRefused = ({ change }: { change: AlbumChange }) => {
    const override = change.state?.override;
    const { failure } = change;
    if (!override || failure?.at !== 'undo') return null;
    return (
        <FailedLine
            message={failure.message}
            onRetry={failure.kind === 'retry' ? () => void change.undo(override) : undefined}
        />
    );
};

/** What lb-bot already changed on this album, with its problems and Undo; nothing when it did not. */
export const AlbumChanged = ({ change }: { change: AlbumChange }) => {
    const override = change.state?.override;
    if (!override) return null;
    const status = rowStatusWords('album', override);
    return (
        <Stack gap="xs">
            <Group gap="sm">
                <Text isMuted size="sm">
                    {override.state === 'failed'
                        ? `A change lb-bot made on ${when(override.setAt)} did not finish (${override.done} of ${override.total} files written).`
                        : releaseUnchanged(override)
                          ? `Cover changed by lb-bot on ${when(override.setAt)}.`
                          : `Changed by lb-bot on ${when(override.setAt)}.`}
                    {status && override.state !== 'failed' ? ` (${status})` : ''}
                </Text>
                <UndoButton change={change} />
            </Group>
            <JobFailures failures={override.failures} />
            <UndoRefused change={change} />
        </Stack>
    );
};
