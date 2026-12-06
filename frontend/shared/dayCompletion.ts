import { windowWaitsOn, type WindowedTask } from './taskWindow.ts';

/**
 * The day is done when it has tasks and every one is completed; an empty day is not a finished one.
 * With `dayKey`, a task that may be done on any day of a range and still has days left can wait,
 * so it neither counts nor keeps the day from being done.
 */
export function allDayTasksComplete(tasks: ReadonlyArray<WindowedTask>, dayKey?: string): boolean {
  const due = dayKey ? tasks.filter(task => !windowWaitsOn(task, dayKey)) : tasks;
  return due.length > 0 && due.every(task => task.completed);
}
