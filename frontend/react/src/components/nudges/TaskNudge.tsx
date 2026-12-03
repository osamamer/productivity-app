import { FormEvent, useEffect, useState } from 'react';
import { Box, Button, TextField } from '@mui/material';
import { addDays, format, parseISO } from 'date-fns';
import { useFieldErrors } from '../../hooks/useFieldErrors';
import { useGlobalTasks } from '../../hooks/useGlobalTasks';
import { taskService } from '../../services/api/taskService';
import { useDefaultTaskTime } from '../../hooks/useDefaultTaskTime';
import { plannedForTomorrowText, plannedNotice } from '../../services/plannedNotice';
import { activityTimerStore } from '../../services/cache/activityTimerStore';
import { nudgeStore } from '../../services/cache/nudgeStore';
import type { Nudge } from '../../types/Nudge';
import type { Task, TaskUpdate } from '../../types/Task';
import { NudgeCardShell } from './NudgeCardShell';
import { useNudgeAction } from './useNudgeAction';

const START_MINUTES = 20;

const REASONS = {
    FOR_ME: 'it’s the afternoon and the thing you picked for yourself is still open.',
    DRIFT: 'its time has passed and an app you chose took most of the last 40 minutes. Checked on this computer only.',
    POSTPONED: 'it has been moved to a later day at least four times.',
};

type Actions = { busy: boolean; answer: (response: string) => Promise<unknown>; run: (work: () => Promise<unknown>) => Promise<void> };

function ShrinkForm({ task, busy, onSave }: { task: Task; busy: boolean; onSave: (name: string) => void }) {
    const [name, setName] = useState(task.name);
    const { errorFor, touchAll } = useFieldErrors({ name: name.trim() ? '' : 'Write the smaller step' });
    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (touchAll()) onSave(name.trim());
    };
    return (
        <Box component="form" noValidate onSubmit={submit} sx={{ display: 'flex', alignItems: 'flex-start', gap: 1, width: '100%' }}>
            <TextField
                autoFocus size="small" fullWidth autoComplete="off" label="A step that takes five minutes"
                value={name} onChange={event => setName(event.target.value)}
                error={Boolean(errorFor('name'))} helperText={errorFor('name')} inputProps={{ maxLength: 200 }}
            />
            <Button type="submit" variant="outlined" disabled={busy} sx={{ height: 40 }}>Save</Button>
        </Box>
    );
}

function StartButtons({ task, kind, date, update, actions: { busy, answer, run } }: {
    task: Task; kind: 'FOR_ME' | 'DRIFT'; date: string; update: (updates: TaskUpdate) => Promise<void>; actions: Actions;
}) {
    const defaultTaskTime = useDefaultTaskTime();
    const start = async () => {
        await activityTimerStore.start({
            title: task.name, targetEndAt: new Date(Date.now() + START_MINUTES * 60_000).toISOString(),
        });
        await answer('STARTED');
    };
    const move = async () => {
        const kept = task.scheduledPerformDateTime?.slice(11, 16);
        const time = kept && kept !== '00:00' ? kept : defaultTaskTime;
        const scheduledPerformDateTime = `${format(addDays(parseISO(date), 1), 'yyyy-MM-dd')}T${time}:00`;
        await update({ scheduledPerformDateTime });
        await answer('MOVED');
        plannedNotice.show(plannedForTomorrowText(task.name, scheduledPerformDateTime));
    };
    return (
        <>
            <Button size="small" variant="outlined" disabled={busy} onClick={() => void run(start)}>Start {START_MINUTES} minutes</Button>
            {kind === 'DRIFT' && <Button size="small" disabled={busy} onClick={() => void run(move)}>Move it to tomorrow</Button>}
            <Button size="small" disabled={busy} onClick={() => void run(() => answer('SKIPPED'))}>
                {kind === 'DRIFT' ? 'I’m on a break' : 'Not today'}
            </Button>
        </>
    );
}

function PostponedButtons({ task, update, actions: { busy, answer, run } }: {
    task: Task; update: (updates: TaskUpdate) => Promise<void>; actions: Actions;
}) {
    const [shrinking, setShrinking] = useState(false);
    const change = (updates: TaskUpdate, response: string) => void run(async () => {
        await update(updates);
        await answer(response);
    });
    if (shrinking) return <ShrinkForm task={task} busy={busy} onSave={name => change({ name }, 'SHRUNK')} />;
    return (
        <>
            <Button size="small" variant="outlined" disabled={busy} onClick={() => setShrinking(true)}>Make it smaller</Button>
            <Button size="small" disabled={busy} onClick={() => change({ scheduledPerformDateTime: '' }, 'UNDATED')}>Take its date off</Button>
            <Button size="small" disabled={busy} onClick={() => void run(() => answer('KEPT'))}>Keep it as it is</Button>
        </>
    );
}

/** A nudge about one task. It goes away by itself when the task is done or gone. */
export function TaskNudge({ nudge }: { nudge: Nudge }) {
    const kind = nudge.kind as keyof typeof REASONS;
    const { todayTasks, replaceTaskInState } = useGlobalTasks({ homeMode: true });
    const { busy, failed, run } = useNudgeAction();
    const [loaded, setLoaded] = useState<Task | null>(null);
    const task = todayTasks.find(candidate => candidate.taskId === nudge.subject) ?? loaded;
    const done = task?.completed ?? false;

    useEffect(() => {
        let cancelled = false;
        taskService.getTask(nudge.subject)
            .then(result => { if (!cancelled) setLoaded(result); })
            .catch(error => console.error('Could not load the task of a nudge:', error));
        return () => { cancelled = true; };
    }, [nudge.subject]);

    useEffect(() => {
        if (!done) return;
        // Doing the task is an answer, so it must not count as ignoring the nudge.
        nudgeStore.answer(nudge.date, nudge.kind, 'DONE')
            .catch(error => console.error('Could not close a finished nudge:', error));
    }, [done, nudge.date, nudge.kind]);

    if (!task || done) return null;
    const update = async (updates: TaskUpdate) => {
        replaceTaskInState(task.taskId, await taskService.updateTask(task.taskId, updates));
    };
    const actions: Actions = { busy, run, answer: response => nudgeStore.answer(nudge.date, nudge.kind, response) };
    const title = kind === 'DRIFT'
        ? `“${task.name}” was planned for ${task.scheduledPerformDateTime?.slice(11, 16) ?? 'now'}`
        : kind === 'FOR_ME' ? `“${task.name}” is still waiting` : `“${task.name}” keeps moving`;
    return (
        <NudgeCardShell title={title} why={REASONS[kind]} failed={failed}>
            {kind === 'POSTPONED'
                ? <PostponedButtons task={task} update={update} actions={actions} />
                : <StartButtons task={task} kind={kind} date={nudge.date} update={update} actions={actions} />}
        </NudgeCardShell>
    );
}
