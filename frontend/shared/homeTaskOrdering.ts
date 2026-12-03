/**
 * How Home orders today's tasks, shared by web and mobile so both list them the same way.
 */
export type HomeOrderedTask = {
    completed: boolean;
    importance: number;
    scheduledPerformDateTime?: string | null;
};

export function compareHomeTasks(first: HomeOrderedTask, second: HomeOrderedTask): number {
    if (first.completed !== second.completed) return first.completed ? 1 : -1;

    // The task snapshot already follows the user's saved order. Returning a tie
    // here lets the stable sort preserve that order instead of moving sibling
    // tasks when their schedule or importance changes.
    return 0;
}

const PRIORITY_WINDOW_MS = 2 * 60 * 60 * 1000;

function orderScheduledTasks<T extends HomeOrderedTask>(tasks: T[]): T[] {
    const chronological = tasks.map(task => ({
        task,
        time: task.scheduledPerformDateTime ? Date.parse(task.scheduledPerformDateTime) : Number.NaN,
    })).sort((first, second) => (Number.isFinite(first.time) ? first.time : Infinity)
        - (Number.isFinite(second.time) ? second.time : Infinity));

    const ordered: T[] = [];
    // Anchor each window to its earliest task so priority comparisons cannot form a cycle.
    for (let start = 0; start < chronological.length;) {
        let end = start + 1;
        while (end < chronological.length
            && chronological[end].time - chronological[start].time <= PRIORITY_WINDOW_MS) {
            end++;
        }
        ordered.push(...chronological.slice(start, end)
            .sort((first, second) => second.task.importance - first.task.importance)
            .map(({ task }) => task));
        start = end;
    }
    return ordered;
}

/**
 * Unfinished tasks before done ones; each part by time, with tasks within two hours of the earliest one in their
 * window ordered by importance. Undated tasks come last and keep the order they were given in (the saved order).
 */
export function orderHomeSchedule<T extends HomeOrderedTask>(tasks: T[]): T[] {
    return [
        ...orderScheduledTasks(tasks.filter(task => !task.completed)),
        ...orderScheduledTasks(tasks.filter(task => task.completed)),
    ];
}

/** Unfinished tasks before done ones, each part strictly by time. Priority only settles equal times; undated come last. */
export function orderHomeByTime<T extends HomeOrderedTask>(tasks: T[]): T[] {
    const time = (task: T) => {
        const parsed = task.scheduledPerformDateTime ? Date.parse(task.scheduledPerformDateTime) : Number.NaN;
        return Number.isFinite(parsed) ? parsed : Number.MAX_SAFE_INTEGER;
    };
    return [...tasks].sort((first, second) => compareHomeTasks(first, second)
        || time(first) - time(second)
        || second.importance - first.importance);
}

type HomeTaskListItem =
    | { kind: 'task'; task: Pick<HomeOrderedTask, 'completed'> }
    | { kind: 'group'; tasks: Pick<HomeOrderedTask, 'completed'>[] };

function isHomeTaskListItemCompleted(item: HomeTaskListItem): boolean {
    return item.kind === 'task'
        ? item.task.completed
        : item.tasks.length > 0 && item.tasks.every(task => task.completed);
}

export type PositionedHomeTaskListItem<I extends HomeTaskListItem = HomeTaskListItem> = {
    item: I;
    /** Position of the item's earliest task in the ordered Home schedule. */
    anchorIndex: number;
    index: number;
};

/** Unfinished rows first, then by where their earliest task sits in the schedule. */
export function compareHomeTaskListItems(first: PositionedHomeTaskListItem, second: PositionedHomeTaskListItem): number {
    return Number(isHomeTaskListItemCompleted(first.item)) - Number(isHomeTaskListItemCompleted(second.item))
        || first.anchorIndex - second.anchorIndex
        || first.index - second.index;
}
