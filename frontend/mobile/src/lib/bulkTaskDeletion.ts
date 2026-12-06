export type RecurringDeleteScope = 'occurrence' | 'future' | 'series';

export type TaskDeletion = { kind: 'task' | RecurringDeleteScope; taskId: string };

type DeletableTask = { taskId: string; taskSeriesId: string | null; seriesOccurrenceAt: string | null };

export function hasRecurringTask(tasks: readonly DeletableTask[]): boolean {
  return tasks.some(task => task.taskSeriesId);
}

/**
 * Turns a multi-selection into one request per task, with the scope applied only to recurring tasks.
 * Each series gets a single future or series request (the server rejects a second one for a series
 * already gone); for future, it starts from the earliest selected occurrence, which stays.
 */
export function planBulkTaskDeletion(tasks: readonly DeletableTask[], scope: RecurringDeleteScope): TaskDeletion[] {
  const plan: TaskDeletion[] = [];
  const bySeries = new Map<string, DeletableTask[]>();
  for (const task of tasks) {
    if (!task.taskSeriesId) plan.push({ kind: 'task', taskId: task.taskId });
    else if (scope === 'occurrence') plan.push({ kind: 'occurrence', taskId: task.taskId });
    else bySeries.set(task.taskSeriesId, [...(bySeries.get(task.taskSeriesId) ?? []), task]);
  }
  for (const occurrences of bySeries.values()) {
    const earliest = [...occurrences].sort((a, b) =>
      (a.seriesOccurrenceAt ?? '').localeCompare(b.seriesOccurrenceAt ?? ''))[0];
    plan.push({ kind: scope, taskId: earliest.taskId });
  }
  return plan;
}
