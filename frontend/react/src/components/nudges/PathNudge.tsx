import { Button } from '@mui/material';
import { addDays, format, parseISO } from 'date-fns';
import { useGlobalTasks } from '../../hooks/useGlobalTasks';
import { usePathsOverview } from '../../hooks/usePathsOverview';
import { taskService } from '../../services/api/taskService';
import { useDefaultTaskTime } from '../../hooks/useDefaultTaskTime';
import { plannedForTomorrowText, plannedNotice } from '../../services/plannedNotice';
import { atDefaultTaskTime } from '../../../../shared/whenDraft';
import { nudgeStore } from '../../services/cache/nudgeStore';
import type { Nudge } from '../../types/Nudge';
import { inputName } from '../paths/signalText';
import { NudgeCardShell } from './NudgeCardShell';
import { pathGap } from './nudgeRules';
import { useNudgeAction } from './useNudgeAction';

/** A path that is behind this week while there is still time. Gone once the path has caught up. */
export function PathNudge({ nudge }: { nudge: Nudge }) {
    const { overview } = usePathsOverview();
    const { addTaskToState } = useGlobalTasks({ homeMode: true });
    const { busy, failed, run } = useNudgeAction();
    const defaultTaskTime = useDefaultTaskTime();
    const road = overview?.paths.find(candidate => candidate.path.id === nudge.subject);
    const gap = road && pathGap(road);
    if (!road || !gap) return null;

    const name = inputName(road.path.signal.inputs[gap.inputIndex]);
    const answer = (response: string) => nudgeStore.answer(nudge.date, nudge.kind, response);
    const plan = async () => {
        const tomorrow = format(addDays(parseISO(nudge.date), 1), 'yyyy-MM-dd');
        const scheduledPerformDateTime = atDefaultTaskTime(tomorrow, defaultTaskTime);
        addTaskToState(await taskService.createTask({ name, description: '', tag: '', importance: 0, scheduledPerformDateTime }));
        await answer('PLANNED');
        plannedNotice.show(plannedForTomorrowText(name, scheduledPerformDateTime));
    };
    return (
        <NudgeCardShell
            title={`${road.path.name}: ${name} ${gap.remaining} more ${gap.remaining === 1 ? 'time' : 'times'}`}
            text={`${gap.daysLeft} days are left, so this week can still be saved.`}
            why="the path is behind for this point in the week."
            failed={failed}
            onClose={() => nudgeStore.dismiss(nudge.date, nudge.kind)}
        >
            <Button size="small" variant="outlined" disabled={busy} onClick={() => void run(plan)}>Plan it for tomorrow</Button>
            <Button size="small" disabled={busy} onClick={() => nudgeStore.dismiss(nudge.date, nudge.kind)}>Let it go this week</Button>
        </NudgeCardShell>
    );
}
