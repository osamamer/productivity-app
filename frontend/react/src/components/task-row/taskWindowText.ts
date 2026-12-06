import { format } from 'date-fns';
import { taskWindow, windowDaysLeft, type WindowedTask } from '../../../../shared/taskWindow.ts';

/** What a ranged task says on its row: "last day", "until Thu" or "until 18 Dec" further out. */
export function windowBadgeText(task: WindowedTask, todayKey: string): string | null {
    const window = taskWindow(task);
    if (!window) return null;
    const left = windowDaysLeft(task, todayKey);
    if (left === 1) return 'last day';
    const end = new Date(`${window.end}T12:00:00`);
    return `until ${format(end, left <= 7 ? 'EEE' : 'd MMM')}`;
}
