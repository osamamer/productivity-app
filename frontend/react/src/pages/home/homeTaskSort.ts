import { compareHomeTasks, orderHomeByTime } from '../../../../shared/homeTaskOrdering';
import { currentPriorityLabel } from '../../components/task-row/taskRowHelpers';
import { getAuthCacheScope } from '../../services/utils/authHeaders';
import type { Task } from '../../types/Task';
import type { TaskGroup } from '../../types/TaskGroup';

/** The sorts a new day can start with. */
export type AutomaticHomeTaskSort = 'priority' | 'time';
/** `custom` is the saved drag and drop order. */
export type HomeTaskSort = AutomaticHomeTaskSort | 'custom';

export type HomeTaskSortState = {
    automatic: AutomaticHomeTaskSort;
    /** The Home day that has a dragged order, which lasts for that day only. */
    customDayKey: string | null;
    customSelected: boolean;
};

const PRIORITY_RANK = { High: 0, Medium: 1, Low: 2 };

const DEFAULT_STATE: HomeTaskSortState = { automatic: 'priority', customDayKey: null, customSelected: false };

function storageKey(): string {
    return `claritard:${getAuthCacheScope()}:home-task-sort`;
}

export function readHomeTaskSortState(): HomeTaskSortState {
    try {
        const stored = JSON.parse(window.localStorage.getItem(storageKey()) ?? '{}') as Partial<HomeTaskSortState> | null;
        return {
            automatic: stored?.automatic === 'time' ? 'time' : 'priority',
            customDayKey: typeof stored?.customDayKey === 'string' ? stored.customDayKey : null,
            customSelected: stored?.customSelected === true,
        };
    } catch (error) {
        console.warn('Unable to read the Home task sort from local storage.', error);
        return DEFAULT_STATE;
    }
}

export function saveHomeTaskSortState(state: HomeTaskSortState): void {
    try {
        window.localStorage.setItem(storageKey(), JSON.stringify(state));
    } catch (error) {
        console.warn('Unable to save the Home task sort to local storage.', error);
    }
}

export function homeTaskSortFor(state: HomeTaskSortState, homeDayKey: string): HomeTaskSort {
    return state.customSelected && state.customDayKey === homeDayKey ? 'custom' : state.automatic;
}

/** `savedOrder` is the full task list, whose order is the one the person last dragged into place. */
export function sortHomeTasks(tasks: Task[], sort: HomeTaskSort, savedOrder: Task[]): Task[] {
    if (sort === 'priority') {
        return orderHomeByTime(tasks).sort((first, second) => compareHomeTasks(first, second)
            || PRIORITY_RANK[currentPriorityLabel(first.importance)] - PRIORITY_RANK[currentPriorityLabel(second.importance)]);
    }
    if (sort === 'time') return orderHomeByTime(tasks);

    const savedIndex = new Map(savedOrder.map((task, index) => [task.taskId, index] as const));
    const indexOf = (task: Task) => savedIndex.get(task.taskId) ?? Number.MAX_SAFE_INTEGER;
    return [...tasks].sort((first, second) => compareHomeTasks(first, second) || indexOf(first) - indexOf(second));
}

/** Task ids from top to bottom as Home draws them: a group's tasks sit together at its earliest one. */
export function displayedTaskIds(tasks: Task[], groups: TaskGroup[]): string[] {
    const groupByTaskId = new Map<string, TaskGroup>();
    groups.forEach(group => group.taskIds.forEach(taskId => {
        if (!groupByTaskId.has(taskId)) groupByTaskId.set(taskId, group);
    }));
    const ordered = new Set<string>();
    tasks.forEach(({ taskId }) => {
        const group = groupByTaskId.get(taskId);
        if (!group) ordered.add(taskId);
        else tasks.filter(task => groupByTaskId.get(task.taskId) === group).forEach(task => ordered.add(task.taskId));
    });
    return [...ordered];
}

/** Every task id in saved order, with the displayed tasks swapped among their own slots to match the screen. */
export function taskIdsWithDisplayedOrder(allTasks: Task[], displayedIds: string[]): string[] {
    const knownIds = new Set(allTasks.map(task => task.taskId));
    const displayed = displayedIds.filter(taskId => knownIds.has(taskId));
    const displayedSet = new Set(displayed);
    let next = 0;
    return allTasks.map(({ taskId }) => displayedSet.has(taskId) ? displayed[next++] : taskId);
}
