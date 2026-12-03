import { FormEvent, useState } from 'react';
import { Box, Button, Chip, TextField, Typography } from '@mui/material';
import { useFieldErrors } from '../../hooks/useFieldErrors';
import { useGlobalTasks } from '../../hooks/useGlobalTasks';
import { taskService } from '../../services/api/taskService';
import { nudgeStore } from '../../services/cache/nudgeStore';
import type { NudgeState } from '../../types/Nudge';
import { NudgeCardShell } from './NudgeCardShell';
import { useNudgeAction } from './useNudgeAction';

const MAX_CHOICES = 6;

/** The morning question on Home: which of today's things is just for you. */
export function MorningPick({ state }: { state: NudgeState }) {
    const { todayTasks, addTaskToState } = useGlobalTasks({ homeMode: true });
    const { busy, failed, run } = useNudgeAction();
    const [changing, setChanging] = useState(false);
    const [name, setName] = useState('');
    const { errorFor, touchAll } = useFieldErrors({ name: name.trim() ? '' : 'Write something first' });
    const picked = state.morning?.taskId ? todayTasks.find(task => task.taskId === state.morning?.taskId) : undefined;

    const save = async (taskId: string | null) => {
        await nudgeStore.saveMorning(state.date, taskId);
        setChanging(false);
        setName('');
    };
    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (!touchAll()) return;
        void run(async () => {
            const task = await taskService.createTask({
                name: name.trim(), description: '', tag: '', importance: 0, scheduledPerformDateTime: `${state.date}T00:00:00`,
            });
            addTaskToState(task);
            await save(task.taskId);
        });
    };

    if (state.morning && !changing) {
        if (!picked || picked.completed) return null;
        return (
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', columnGap: 1, mb: 2 }}>
                <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>Just for you today: {picked.name}</Typography>
                <Button size="small" onClick={() => setChanging(true)} sx={{ textTransform: 'none' }}>Change</Button>
            </Box>
        );
    }
    return (
        <NudgeCardShell title="What’s just for you today?" why="it’s the start of your day." failed={failed}>
            {todayTasks.filter(task => !task.completed).slice(0, MAX_CHOICES).map(task => (
                <Chip key={task.taskId} label={task.name} disabled={busy} onClick={() => void run(() => save(task.taskId))} />
            ))}
            <Box component="form" noValidate onSubmit={submit} sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, width: '100%' }}>
                <TextField
                    size="small" fullWidth autoComplete="off" label="Or something else"
                    value={name} onChange={event => setName(event.target.value)}
                    error={Boolean(errorFor('name'))} helperText={errorFor('name')}
                    inputProps={{ maxLength: 200 }}
                />
                <Button type="submit" variant="outlined" disabled={busy} sx={{ height: 40 }}>Pick</Button>
            </Box>
            <Button size="small" disabled={busy} onClick={() => void run(() => save(null))}>Nothing today</Button>
        </NudgeCardShell>
    );
}
