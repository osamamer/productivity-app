import { useState } from 'react';
import { Box, Button, Stack, Typography } from '@mui/material';
import { TaskReminderPicker } from '../task/TaskReminderPicker';
import type { Task } from '../../types/Task';

/**
 * Home's reminder popup. A one-off task saves as soon as a reminder is picked; a repeating one first asks
 * whether the pick is for this occurrence or all of them.
 */
export function HomeTaskReminderEditor({ task, onSave, onSaveSeries }: {
    task: Task;
    onSave: (reminderMinutesBefore: number | null) => void;
    onSaveSeries: (seriesId: string, reminderMinutesBefore: number | null) => void;
}) {
    const [pending, setPending] = useState<{ value: number | null } | null>(null);
    const saved = task.reminderMinutesBefore ?? null;
    const value = pending ? pending.value : saved;

    const choose = (next: number | null) => {
        if (!task.taskSeriesId) onSave(next);
        else setPending(next === saved ? null : { value: next });
    };

    const confirm = (wholeSeries: boolean) => {
        if (!pending) return;
        if (wholeSeries && task.taskSeriesId) onSaveSeries(task.taskSeriesId, pending.value);
        else onSave(pending.value);
        setPending(null);
    };

    return (
        <Box onClick={event => event.stopPropagation()}>
            <Typography variant="subtitle2" sx={{ mb: 1.25 }} noWrap>
                {saved == null ? 'Add reminder' : 'Edit reminder'}
            </Typography>
            <TaskReminderPicker
                value={value}
                scheduledAt={task.scheduledPerformDateTime}
                disabled={!task.scheduledPerformDateTime}
                onChange={choose}
            />
            {!task.scheduledPerformDateTime && (
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                    Schedule this task first to add a reminder.
                </Typography>
            )}
            {value != null && (
                <Button size="small" color="error" sx={{ mt: 1.25 }} onClick={() => choose(null)}>
                    Delete reminder
                </Button>
            )}
            {pending && (
                <Stack spacing={0.75} sx={{ mt: 1.25 }}>
                    <Typography variant="caption" color="text.secondary">
                        {pending.value == null ? 'Delete the reminder for' : 'Change the reminder for'}
                    </Typography>
                    <Stack direction="row" spacing={1}>
                        <Button size="small" variant="outlined" fullWidth onClick={() => confirm(false)}>
                            This occurrence
                        </Button>
                        <Button size="small" variant="contained" fullWidth onClick={() => confirm(true)}>
                            All occurrences
                        </Button>
                    </Stack>
                </Stack>
            )}
        </Box>
    );
}
