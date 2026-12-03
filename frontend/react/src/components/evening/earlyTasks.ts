import { format } from 'date-fns';
import { Task } from '../../types/Task';

/** Open tasks still ahead this morning. A task at midnight has no real time of its own. */
export function earlyTasks(tasks: Task[], now: Date): Task[] {
    const today = format(now, 'yyyy-MM-dd');
    return tasks.filter(task => {
        const scheduled = task.scheduledPerformDateTime;
        if (!scheduled || task.completed || scheduled.slice(0, 10) !== today) return false;
        const time = scheduled.slice(11, 16);
        return time !== '00:00' && time < '12:00' && new Date(scheduled) > now;
    });
}
