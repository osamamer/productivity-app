/**
 * A task just marked done keeps its place for a moment so its check and strikethrough can be seen before the
 * list hides it or moves it down. Lists are laid out with open stand-ins, then shown with the real tasks.
 */
export const COMPLETION_SETTLE_MS = 600;

type CompletableTask = { taskId: string; completed: boolean };

const NONE: ReadonlySet<string> = new Set();

/** The held tasks that are still done: one reopened meanwhile needs no stand-in. */
export function settlingTaskIds(tasks: CompletableTask[], heldTaskIds: ReadonlySet<string>): ReadonlySet<string> {
    if (heldTaskIds.size === 0) return NONE;
    const settling = tasks.filter(task => task.completed && heldTaskIds.has(task.taskId)).map(task => task.taskId);
    return settling.length > 0 ? new Set(settling) : NONE;
}

function withCompletion<T extends CompletableTask>(tasks: T[], taskIds: ReadonlySet<string>, completed: boolean): T[] {
    if (!tasks.some(task => taskIds.has(task.taskId) && task.completed !== completed)) return tasks;
    return tasks.map(task => taskIds.has(task.taskId) ? { ...task, completed } : task);
}

/** The tasks to lay a list out with. */
export function standInsForSettling<T extends CompletableTask>(tasks: T[], settling: ReadonlySet<string>): T[] {
    return withCompletion(tasks, settling, false);
}

type ListItem<T> = { kind: 'task'; task: T } | { kind: 'group'; tasks: T[] };

/** Puts the done tasks back into rows laid out with stand-ins. */
export function showSettlingAsDone<T extends CompletableTask, I extends ListItem<T>>(
    items: I[],
    settling: ReadonlySet<string>,
): I[] {
    if (settling.size === 0) return items;
    return items.map(item => item.kind === 'task'
        ? { ...item, task: withCompletion([item.task], settling, true)[0] }
        : { ...item, tasks: withCompletion(item.tasks, settling, true) });
}
