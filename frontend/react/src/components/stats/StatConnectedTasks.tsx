import { useCallback, useEffect, useState } from 'react';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import { StatDefinition, StatLinkedSeries, StatLinkedTasks } from '../../types/Stats';
import { statService } from '../../services/api/statService';
import { taskService } from '../../services/api/taskService';
import {
    describeRepeat, formatWhen, hasCompetingRepeatingTasks, linkReasonText, visibleSeries,
} from './statConnectedTasksUtils';

type Props = {
    definition: StatDefinition;
    disabled?: boolean;
    onChanged: (updated?: StatDefinition) => void;
};

type PendingAction = { seriesId: string; kind: 'stop' | 'unlink' };

/**
 * Lists the tasks whose completion counts for a yes/no stat, and lets a repeating one be stopped. Stopping
 * keeps past occurrences and every stat entry.
 */
export function StatConnectedTasks({ definition, disabled = false, onChanged }: Props) {
    const [linked, setLinked] = useState<StatLinkedTasks | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [confirming, setConfirming] = useState<PendingAction | null>(null);
    const [working, setWorking] = useState(false);

    const load = useCallback(() => {
        let cancelled = false;
        statService.getLinkedTasks(definition.id)
            .then(result => { if (!cancelled) setLinked(result); })
            .catch(loadError => {
                console.error('Failed to load connected tasks:', loadError);
                if (!cancelled) setError('Could not load the connected tasks.');
            });
        return () => { cancelled = true; };
    }, [definition.id]);

    useEffect(() => load(), [load, definition.recurringTaskSeriesId]);

    const run = (action: PendingAction, series: StatLinkedSeries) => {
        if (confirming?.seriesId !== action.seriesId || confirming.kind !== action.kind) {
            setConfirming(action);
            return;
        }
        setWorking(true);
        setError(null);
        const request: Promise<StatDefinition | void> = action.kind === 'unlink'
            ? statService.unlinkFocusTask(definition.id, series.name)
            : series.statsOwnRepeatingTask
                ? statService.deleteRecurringTaskFutureOccurrences(definition.id)
                : taskService.stopTaskSeries(series.seriesId);
        request
            .then(updated => {
                setConfirming(null);
                onChanged(updated ?? undefined);
                load();
            })
            .catch(actionError => {
                console.error('Failed to change a connected task:', actionError);
                setError(action.kind === 'unlink' ? 'Could not unlink that task.' : 'Could not stop that task.');
            })
            .finally(() => setWorking(false));
    };

    if (!linked) {
        return error ? <Alert severity="error">{error}</Alert> : null;
    }

    const series = visibleSeries(linked);
    const nothing = series.length === 0 && linked.tasks.length === 0 && linked.lookalikeSeries.length === 0;
    const busy = disabled || working;

    const seriesRow = (item: StatLinkedSeries) => {
        const stopLabel = item.statsOwnRepeatingTask ? 'Remove upcoming' : 'Stop repeating';
        const confirmingStop = confirming?.seriesId === item.seriesId && confirming.kind === 'stop';
        const confirmingUnlink = confirming?.seriesId === item.seriesId && confirming.kind === 'unlink';
        return (
            <Box key={item.seriesId} sx={{ py: 0.75, borderTop: 1, borderColor: 'divider' }}>
                <Typography variant="body2" fontWeight={600}>{item.name}</Typography>
                <Typography variant="caption" color="text.secondary" component="div">
                    {describeRepeat(item)} · {linkReasonText(item.reason)}
                    {!item.active && ' · stopped'}
                </Typography>
                <Typography variant="caption" color="text.secondary" component="div">
                    {item.nextAt ? `Next ${formatWhen(item.nextAt)} · ${item.upcomingCount} upcoming` : 'Nothing upcoming'}
                    {item.completedCount > 0 && ` · ${item.completedCount} done`}
                </Typography>
                {item.active && (
                    <Stack direction="row" spacing={1} sx={{ mt: 0.5 }}>
                        <Button size="small" color={confirmingStop ? 'warning' : 'primary'} disabled={busy}
                                onClick={() => run({ seriesId: item.seriesId, kind: 'stop' }, item)}>
                            {confirmingStop ? `${stopLabel}? Click again` : stopLabel}
                        </Button>
                        {item.reason === 'SAME_NAME' && (
                            <Button size="small" color={confirmingUnlink ? 'warning' : 'primary'} disabled={busy}
                                    onClick={() => run({ seriesId: item.seriesId, kind: 'unlink' }, item)}>
                                {confirmingUnlink ? 'Unlink? Click again' : 'Unlink name'}
                            </Button>
                        )}
                    </Stack>
                )}
            </Box>
        );
    };

    return (
        <Box>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 0.5 }}>
                Connected tasks
            </Typography>
            {nothing && (
                <Typography variant="caption" color="text.secondary">No task counts for this stat yet.</Typography>
            )}
            {hasCompetingRepeatingTasks(linked) && (
                <Alert severity="info" sx={{ mb: 1 }}>
                    More than one repeating task counts for this stat. Stop the one you are replacing.
                </Alert>
            )}
            {series.map(seriesRow)}
            {linked.tasks.map(task => (
                <Box key={task.taskId} sx={{ py: 0.75, borderTop: 1, borderColor: 'divider' }}>
                    <Typography variant="body2" fontWeight={600}>{task.name}</Typography>
                    <Typography variant="caption" color="text.secondary" component="div">
                        {formatWhen(task.scheduledAt)} · {linkReasonText(task.reason)}{task.completed && ' · done'}
                    </Typography>
                </Box>
            ))}
            {linked.lookalikeSeries.length > 0 && (
                <>
                    <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 1 }}>
                        These repeat under the same name but no longer count, because the stat has its own
                        repeating task.
                    </Typography>
                    {linked.lookalikeSeries.map(seriesRow)}
                </>
            )}
            <Typography variant="caption" color="text.secondary" component="div" sx={{ mt: 0.5 }}>
                Stopping keeps past tasks and every stat entry.
            </Typography>
            {error && <Alert severity="error" sx={{ mt: 1 }}>{error}</Alert>}
        </Box>
    );
}
