import { useState } from 'react';
import { Alert, Box, Button, Typography } from '@mui/material';
import { addHours, format, parseISO, subDays } from 'date-fns';
import { useGlobalTasks } from '../../hooks/useGlobalTasks';
import { taskService } from '../../services/api/taskService';
import { eveningStore } from '../../services/cache/eveningStore';
import { EveningEntry } from '../../types/Evening';
import { earlyTasks } from './earlyTasks';
import { wasLate } from './eveningClock';

const MOVE_HOURS = 2;

/** The morning after: what was parked last night, and an easier start after a late one. */
export function MorningFollowUp({ date, previous }: { date: string; previous: EveningEntry }) {
    const { todayTasks, addTaskToState, replaceTaskInState } = useGlobalTasks({ homeMode: true });
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    const [noteHandled, setNoteHandled] = useState(false);
    const [moved, setMoved] = useState(false);
    const early = wasLate(previous) ? earlyTasks(todayTasks, new Date()) : [];
    const note = noteHandled ? null : previous.parkedNote;

    const run = async (work: () => Promise<void>) => {
        setBusy(true);
        setFailed(false);
        try {
            await work();
        } catch (error) {
            console.error('Could not finish the morning follow-up:', error);
            setFailed(true);
        } finally {
            setBusy(false);
        }
    };
    const makeTask = () => run(async () => {
        addTaskToState(await taskService.createTask({
            name: (previous.parkedNote ?? '').slice(0, 200), description: '', tag: '', importance: 0,
            scheduledPerformDateTime: `${date}T00:00:00`,
        }));
        setNoteHandled(true);
    });
    const moveEarly = () => run(async () => {
        for (const task of early) {
            const later = format(addHours(new Date(task.scheduledPerformDateTime as string), MOVE_HOURS), "yyyy-MM-dd'T'HH:mm:ss");
            replaceTaskInState(task.taskId, await taskService.updateTask(task.taskId, { scheduledPerformDateTime: later }));
        }
        setMoved(true);
    });
    const finish = () => run(() => eveningStore.finishFollowUp(format(subDays(parseISO(date), 1), 'yyyy-MM-dd')));

    return (
        <Box sx={{ backgroundColor: 'background.paper', borderRadius: 3, px: 2.5, py: 2, mb: 3, boxShadow: '0 2px 16px rgba(0,0,0,0.06)', textAlign: 'left' }}>
            <Typography sx={{ fontWeight: 700 }}>{wasLate(previous) ? 'Late night? Start lighter.' : 'From last night'}</Typography>
            {failed && <Alert severity="warning" sx={{ my: 1 }}>Could not save this right now. Try again.</Alert>}
            {note && <Typography sx={{ mt: 1, overflowWrap: 'anywhere' }}>You parked: “{note}”</Typography>}
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1.5, '& .MuiButton-root': { textTransform: 'none' } }}>
                {note && <Button size="small" variant="outlined" disabled={busy} onClick={() => void makeTask()}>Make it a task</Button>}
                {early.length > 0 && !moved && (
                    <Button size="small" variant="outlined" disabled={busy} onClick={() => void moveEarly()}>
                        Move {early.length === 1 ? '1 early task' : `${early.length} early tasks`} {MOVE_HOURS} hours later
                    </Button>
                )}
                <Button size="small" disabled={busy} onClick={() => void finish()}>Done</Button>
            </Box>
        </Box>
    );
}
