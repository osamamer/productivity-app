import { Box, TextField, Typography } from '@mui/material';
import { useState, type KeyboardEvent } from 'react';
import { StrikeThroughText } from '../task/StrikeThroughText';
import { TaskCheckbox } from '../task/TaskCheckbox';
import { STRIKE_DURATION_MS } from '../task/taskCompletionMotion';
import { taskService } from '../../services/api/taskService';
import type { Task } from '../../types/Task';

interface Props {
    checkpointId: string;
    tasks: Task[];
    onChanged: () => void;
}

/** The tasks under one checkpoint: tick them off or add another. */
export function CheckpointTasks({ checkpointId, tasks, onChanged }: Props) {
    const [name, setName] = useState('');
    const [error, setError] = useState<string | null>(null);
    /** What the user last ticked, shown until a refetch brings the task itself up to date. */
    const [toggled, setToggled] = useState<ReadonlyMap<string, boolean>>(() => new Map());
    const isCompleted = (task: Task) => toggled.get(task.taskId) ?? task.completed;
    const [shownTasks, setShownTasks] = useState(tasks);
    if (shownTasks !== tasks) {
        setShownTasks(tasks);
        const completedById = new Map(tasks.map(task => [task.taskId, task.completed]));
        setToggled(new Map([...toggled].filter(([taskId, completed]) => completedById.get(taskId) === !completed)));
    }

    const add = async (event: KeyboardEvent) => {
        if (event.key !== 'Enter') return;
        // Adding a task never confirms the dialog around it.
        event.preventDefault();
        event.stopPropagation();
        if (!name.trim()) return;
        try {
            // Unscheduled: a project task waits until the user picks a day.
            await taskService.createTask({ name: name.trim(), description: '', scheduledPerformDateTime: '', tag: '', importance: 5, checkpointId });
            setName('');
            onChanged();
        } catch (createError) {
            console.error('Could not add the task:', createError);
            setError('Could not add the task.');
        }
    };

    const toggle = async (task: Task) => {
        const completed = !isCompleted(task);
        setToggled(previous => new Map(previous).set(task.taskId, completed));
        try {
            await taskService.toggleTaskCompletion(task.taskId, completed);
            onChanged();
        } catch (toggleError) {
            console.error('Could not update the task:', toggleError);
            setToggled(previous => new Map(previous).set(task.taskId, !completed));
            setError('Could not update the task.');
        }
    };

    return (
        <Box sx={{ pl: 1 }}>
            {tasks.map(task => (
                <Box key={task.taskId} sx={{ display: 'flex', alignItems: 'center' }}>
                    <TaskCheckbox checked={isCompleted(task)} onChange={() => toggle(task)} inputProps={{ 'aria-label': `Done: ${task.name}` }} />
                    <Typography variant="body2" sx={{ transition: `color ${STRIKE_DURATION_MS}ms`, color: isCompleted(task) ? 'text.secondary' : 'text.primary' }}>
                        <StrikeThroughText completed={isCompleted(task)}>{task.name}</StrikeThroughText>
                    </Typography>
                </Box>
            ))}
            <TextField size="small" variant="standard" fullWidth placeholder="Add a task" value={name}
                       inputProps={{ 'aria-label': 'Add a task to this checkpoint' }}
                       onChange={event => setName(event.target.value)} onKeyDown={add} sx={{ mt: 0.5, mb: 1 }} />
            {error && <Typography variant="caption" color="error">{error}</Typography>}
        </Box>
    );
}
