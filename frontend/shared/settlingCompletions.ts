/**
 * A task whose completion just changed keeps its place for a moment, so its check and strikethrough can be seen
 * before the list hides or moves it. Lists are laid out with stand-ins in the old state, then shown with the real
 * tasks.
 */
export const COMPLETION_SETTLE_MS = 250;

/** Held tasks, each with the completion its row is still laid out with. */
export type HeldCompletions = ReadonlyMap<string, boolean>;

type CompletableTask = { taskId: string; completed: boolean };

const NONE: ReadonlySet<string> = new Set();

/** The held tasks that still differ from their layout: one toggled back meanwhile needs no stand-in. */
export function settlingTaskIds(tasks: CompletableTask[], held: HeldCompletions): ReadonlySet<string> {
    if (held.size === 0) return NONE;
    const settling = tasks
        .filter(task => held.has(task.taskId) && held.get(task.taskId) !== task.completed)
        .map(task => task.taskId);
    return settling.length > 0 ? new Set(settling) : NONE;
}

function withCompletionFlipped<T extends CompletableTask>(tasks: T[], taskIds: ReadonlySet<string>): T[] {
    if (!tasks.some(task => taskIds.has(task.taskId))) return tasks;
    return tasks.map(task => taskIds.has(task.taskId) ? { ...task, completed: !task.completed } : task);
}

/** The tasks to lay a list out with. */
export function standInsForSettling<T extends CompletableTask>(tasks: T[], settling: ReadonlySet<string>): T[] {
    return withCompletionFlipped(tasks, settling);
}

type ListItem<T> = { kind: 'task'; task: T } | { kind: 'group'; tasks: T[] };

/** Puts the real tasks back into rows laid out with stand-ins. */
export function replaceStandIns<T extends CompletableTask, I extends ListItem<T>>(
    items: I[],
    settling: ReadonlySet<string>,
): I[] {
    if (settling.size === 0) return items;
    return items.map(item => item.kind === 'task'
        ? { ...item, task: withCompletionFlipped([item.task], settling)[0] }
        : { ...item, tasks: withCompletionFlipped(item.tasks, settling) });
}
