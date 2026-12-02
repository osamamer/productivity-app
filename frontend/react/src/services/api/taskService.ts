import { apiFetch } from '../utils/apiFetch';
import { Task, TaskUpdate } from '../../types/Task';
import { TaskToCreate } from '../../types/TaskToCreate';
import { getAuthHeaders } from '../utils/authHeaders';
import { PomodoroPhase, PomodoroStatus } from '../../types/PomodoroStatus';
import { TaskPomodoroStats, TodayFocusSummary } from '../../types/TaskPomodoroStats';
import { invalidateTaskPomodoroStats, setCachedTaskPomodoroStats } from '../cache/taskPomodoroStatsCache';
import { CachedResource } from '../cache/ttlCache';
import { getAuthCacheScope } from '../utils/authHeaders';
import { getHomeDisplayDate, homeDayTailDateKey, isInHomeDay } from '../utils/homeDay';
import { getRuntimeUserPreference } from '../userPreferenceStore';
import { dateKey } from '../utils/taskDate';
import { clearTaskSubtasksCache, invalidateTaskSubtasks, loadTaskSubtasks } from '../cache/taskSubtasksCache';
import { TaskSeries } from '../../types/TaskSeries';
import { TaskRecurrenceDraft } from '../../types/TaskRecurrence';
import { invalidateResource, subscribeToResourceInvalidation } from '../cache/resourceInvalidation';
import {
    clearTaskSeriesCache,
    loadTaskSeries,
    setCachedTaskSeries,
} from '../cache/taskSeriesCache';
import {
    clearTaskDetailsCache,
    getCachedTaskDetails,
    invalidateTaskDetails,
    loadTaskDetails,
    setCachedTaskDetails,
} from '../cache/taskDetailsCache';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:8080';
const TASK_URL = `${API_BASE_URL}/api/v1/tasks`;
const TASK_SERIES_URL = `${API_BASE_URL}/api/v1/task-series`;
const SESSION_URL = `${API_BASE_URL}/api/v1/session`;
const POMODORO_URL = `${API_BASE_URL}/api/v1/pomodoro`;
// Task data changes through this service and is explicitly invalidated after
// mutations, so it can stay warm for the lifetime of a normal work session.
const TASK_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const TASK_SNAPSHOT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const TASK_PAGE_BATCH_SIZE = 30;

export class PomodoroAdjustmentConflictError extends Error {
    constructor() {
        super('The Pomodoro phase changed before the time adjustment was applied.');
        this.name = 'PomodoroAdjustmentConflictError';
    }
}

export type TaskPageInitialSnapshot = {
    tasks: Task[];
    hasMoreFutureTasks: boolean;
    hasMorePastTasks: boolean;
};

type TaskPageTaskDto = {
    task: Task;
    focusHistory: TaskPomodoroStats;
};

type DeleteTaskOptions = {
    notifyResource?: boolean;
};

type TaskUpdateOptions = {
    notifyResource?: boolean;
};

export type TaskDeletionReceipt = {
    taskIds: string[];
    taskSeriesIds: string[];
    taskSessionIds: string[];
    scheduledJobIds: string[];
    pomodoroIds: string[];
    reminderIds: string[];
    taskGroupIds: string[];
    taskGroupMembershipIds: string[];
    linkedStatDefinitionsBySeries: Record<string, string>;
    taskSeriesStatesToRestore: Record<string, { recurrenceEndDate: string | null; active: boolean }>;
    statEntriesToRestore: Array<{
        statDefinitionId: string;
        date: string;
        existed: boolean;
        value: number | null;
        status: string | null;
        additionalValues: Record<string, number>;
    }>;
};

export async function readTaskDeletionReceipt(response: Response): Promise<TaskDeletionReceipt | null> {
    if (response.status === 204) {
        console.warn('Delete succeeded without an undo receipt; Undo is unavailable until the backend is updated.');
        return null;
    }
    try {
        const value: unknown = await response.json();
        if (!value || typeof value !== 'object') return null;
        const receipt = value as Partial<TaskDeletionReceipt>;
        const listFields: Array<keyof Pick<
            TaskDeletionReceipt,
            'taskIds' | 'taskSeriesIds' | 'taskSessionIds' | 'scheduledJobIds' | 'pomodoroIds'
            | 'reminderIds' | 'taskGroupIds' | 'taskGroupMembershipIds'
        >> = [
            'taskIds', 'taskSeriesIds', 'taskSessionIds', 'scheduledJobIds', 'pomodoroIds',
            'reminderIds', 'taskGroupIds', 'taskGroupMembershipIds',
        ];
        if (listFields.some(field => !Array.isArray(receipt[field]))
            || !receipt.linkedStatDefinitionsBySeries
            || typeof receipt.linkedStatDefinitionsBySeries !== 'object') {
            console.warn('Delete succeeded but returned no usable undo receipt.');
            return null;
        }
        return {
            ...receipt,
            taskSeriesStatesToRestore: receipt.taskSeriesStatesToRestore ?? {},
            statEntriesToRestore: receipt.statEntriesToRestore ?? [],
        } as TaskDeletionReceipt;
    } catch (error) {
        console.error('Task deletion succeeded but its undo receipt could not be read:', error);
        return null;
    }
}

type RestoreTaskDeletionOptions = {
    notifyResource?: boolean;
};

function emptyTaskDeletionReceipt(): TaskDeletionReceipt {
    return {
        taskIds: [],
        taskSeriesIds: [],
        taskSessionIds: [],
        scheduledJobIds: [],
        pomodoroIds: [],
        reminderIds: [],
        taskGroupIds: [],
        taskGroupMembershipIds: [],
        linkedStatDefinitionsBySeries: {},
        taskSeriesStatesToRestore: {},
        statEntriesToRestore: [],
    };
}

export function mergeTaskDeletionReceipts(
    receipts: Array<TaskDeletionReceipt | null | undefined>,
): TaskDeletionReceipt | null {
    if (receipts.some(receipt => receipt == null)) return null;
    const merged = emptyTaskDeletionReceipt();
    const listKeys = [
        'taskIds', 'taskSeriesIds', 'taskSessionIds', 'scheduledJobIds', 'pomodoroIds',
        'reminderIds', 'taskGroupIds', 'taskGroupMembershipIds',
    ] as const;
    receipts.filter((receipt): receipt is TaskDeletionReceipt => Boolean(receipt)).forEach(receipt => {
        listKeys.forEach(key => {
            merged[key] = [...new Set([...merged[key], ...receipt[key]])];
        });
        Object.assign(merged.linkedStatDefinitionsBySeries, receipt.linkedStatDefinitionsBySeries);
        Object.assign(merged.taskSeriesStatesToRestore, receipt.taskSeriesStatesToRestore ?? {});
        const seenStatEntries = new Set(merged.statEntriesToRestore.map(
            entry => `${entry.statDefinitionId}:${entry.date}`,
        ));
        receipt.statEntriesToRestore?.forEach(entry => {
            const key = `${entry.statDefinitionId}:${entry.date}`;
            if (!seenStatEntries.has(key)) {
                seenStatEntries.add(key);
                merged.statEntriesToRestore.push(entry);
            }
        });
    });
    return merged;
}
const mainTasksCache = new CachedResource<Task[]>({ ttlMs: TASK_CACHE_TTL_MS, maxEntries: 4 });
const todayTasksCache = new CachedResource<Task[]>({ ttlMs: TASK_CACHE_TTL_MS, maxEntries: 4 });
const taskPageInitialCache = new CachedResource<TaskPageInitialSnapshot>({ ttlMs: TASK_CACHE_TTL_MS, maxEntries: 4 });
const taskPageBatchCache = new CachedResource<Task[]>({ ttlMs: TASK_CACHE_TTL_MS, maxEntries: 12 });
const homeOlderTasksCache = new CachedResource<Task[]>({ ttlMs: TASK_CACHE_TTL_MS, maxEntries: 4 });
const homeDayTasksCache = new CachedResource<Task[]>({ ttlMs: TASK_CACHE_TTL_MS, maxEntries: 8 });
// A Home deletion waits briefly for undo, and other callers can have older
// requests in flight. Keep per-user tombstones outside response caches so
// every task response is filtered until the deletion is undone or the user
// leaves the session.
const deletedTaskIdsByScope = new Map<string, Set<string>>();

function deletedTaskIds(): Set<string> {
    const scope = getAuthCacheScope();
    const existing = deletedTaskIdsByScope.get(scope);
    if (existing) return existing;

    const created = new Set<string>();
    deletedTaskIdsByScope.set(scope, created);
    return created;
}

function filterDeletedTasks(tasks: Task[]): Task[] {
    const deletedIds = deletedTaskIds();
    return tasks.filter(task => !task.skipped && !deletedIds.has(task.taskId));
}

function isDeletedTask(taskId: string): boolean {
    return deletedTaskIds().has(taskId);
}

function mainTasksCacheKey(): string {
    return `${getAuthCacheScope()}:main-tasks`;
}

function mainTasksStorageKey(): string {
    return `claritard:${mainTasksCacheKey()}`;
}

function readPersistedMainTasks(): Task[] | undefined {
    if (typeof window === 'undefined') return undefined;

    try {
        const raw = window.sessionStorage.getItem(mainTasksStorageKey());
        if (!raw) return undefined;

        const snapshot = JSON.parse(raw) as { savedAt?: number; tasks?: Task[] };
        const savedAt = snapshot.savedAt;
        if (!Array.isArray(snapshot.tasks) || typeof savedAt !== 'number' || !Number.isFinite(savedAt)) {
            return undefined;
        }
        if (Date.now() - savedAt > TASK_SNAPSHOT_MAX_AGE_MS) {
            window.sessionStorage.removeItem(mainTasksStorageKey());
            return undefined;
        }
        return filterDeletedTasks(snapshot.tasks);
    } catch (error) {
        console.warn('Could not read the cached task snapshot:', error);
        return undefined;
    }
}

function persistMainTasks(tasks: Task[]): void {
    if (typeof window === 'undefined') return;

    try {
        window.sessionStorage.setItem(mainTasksStorageKey(), JSON.stringify({
            savedAt: Date.now(),
            tasks: filterDeletedTasks(tasks),
        }));
    } catch (error) {
        console.warn('Could not persist the cached task snapshot:', error);
    }
}

function currentTaskDateKey(): string {
    const now = new Date();
    return [
        now.getFullYear(),
        String(now.getMonth() + 1).padStart(2, '0'),
        String(now.getDate()).padStart(2, '0'),
    ].join('-');
}

function todayTasksCacheKey(): string {
    return `${getAuthCacheScope()}:today-tasks:${currentTaskDateKey()}`;
}

function homeOlderTasksCacheKey(): string {
    return `${getAuthCacheScope()}:home-older-tasks:${currentTaskDateKey()}`;
}

async function fetchTasksScheduledOn(date: string, forceRefresh: boolean): Promise<Task[]> {
    const key = homeDayTasksCacheKey(date);
    if (forceRefresh) homeDayTasksCache.invalidate(key);
    return homeDayTasksCache.get(key, async () => {
        const response = await apiFetch(`${TASK_URL}?date=${encodeURIComponent(date)}`, {
            headers: getAuthHeaders(),
        });
        if (!response.ok) throw new Error('Failed to fetch Home tasks for the selected day');
        return response.json() as Promise<Task[]>;
    });
}

function homeDayTasksCacheKey(date: string): string {
    return `${getAuthCacheScope()}:home-day-tasks:${date}`;
}

function invalidateTodayTasksCache(): void {
    todayTasksCache.invalidate(todayTasksCacheKey());
}

function invalidateMainTasksCache(): void {
    mainTasksCache.invalidate(mainTasksCacheKey());
    if (typeof window !== 'undefined') {
        try {
            window.sessionStorage.removeItem(mainTasksStorageKey());
        } catch (error) {
            console.warn('Could not invalidate the cached task snapshot:', error);
        }
    }
}

function invalidateTaskViewCaches(): void {
    invalidateTodayTasksCache();
    homeOlderTasksCache.invalidate(homeOlderTasksCacheKey());
    homeDayTasksCache.clear();
    invalidateTaskPageCache();
}

function invalidateTaskListCaches(): void {
    invalidateMainTasksCache();
    invalidateTaskViewCaches();
}

function markTasksDeleted(taskIds: string[]): void {
    if (taskIds.length === 0) return;

    const deletedIds = deletedTaskIds();
    taskIds.forEach(taskId => {
        deletedIds.add(taskId);
        invalidateTaskSubtasks(taskId);
        invalidateTaskDetails(taskId);
    });
    invalidateTaskListCaches();
}

function restoreTasks(taskIds: string[]): void {
    if (taskIds.length === 0) return;

    const deletedIds = deletedTaskIds();
    taskIds.forEach(taskId => {
        deletedIds.delete(taskId);
        invalidateTaskSubtasks(taskId);
        invalidateTaskDetails(taskId);
    });
    invalidateTaskListCaches();
}

function invalidateTaskPageCache(): void {
    taskPageInitialCache.clear();
    taskPageBatchCache.clear();
}

function invalidatePomodoroData(taskId: string): void {
    invalidateTaskPomodoroStats(taskId);
    invalidateResource('stats', 'task');
    invalidateResource('tasks');
}

function clearTaskDataCaches(): void {
    mainTasksCache.clear();
    if (typeof window !== 'undefined') {
        try {
            window.sessionStorage.removeItem(mainTasksStorageKey());
        } catch (error) {
            console.warn('Could not clear the cached task snapshot:', error);
        }
    }
    todayTasksCache.clear();
    homeOlderTasksCache.clear();
    homeDayTasksCache.clear();
    invalidateTaskPageCache();
    clearTaskSubtasksCache();
    clearTaskSeriesCache();
    clearTaskDetailsCache();
}

function getMainTasksSnapshotForMutation(): Task[] | undefined {
    return mainTasksCache.getStale(mainTasksCacheKey()) ?? readPersistedMainTasks();
}

function setMainTasksSnapshot(tasks: Task[]): void {
    const visibleTasks = filterDeletedTasks(tasks);
    mainTasksCache.set(mainTasksCacheKey(), visibleTasks, TASK_CACHE_TTL_MS);
    persistMainTasks(visibleTasks);
}

function cacheMainTasks(tasks: Task[]): void {
    const currentTasks = getMainTasksSnapshotForMutation();
    if (!currentTasks) return;

    const nextTasks = [...currentTasks];
    tasks.filter(task => !task.parentId).forEach(task => {
        const existingIndex = nextTasks.findIndex(candidate => candidate.taskId === task.taskId);
        if (existingIndex === -1) {
            nextTasks.unshift(task);
        } else {
            nextTasks[existingIndex] = task;
        }
    });
    setMainTasksSnapshot(nextTasks);
}

subscribeToResourceInvalidation('stats', origin => {
    if (origin === 'task' || origin === 'stat-group') return;
    clearTaskDataCaches();
    // Stat writes can change linked task state, so fan them into task views and derived task caches.
    invalidateResource('tasks', 'stat');
});

function taskPageBatchCacheKey(
    period: 'PAST' | 'FUTURE',
    limit: number,
    offset: number,
    completed?: boolean,
): string {
    const completionFilter = completed === undefined ? 'all' : String(completed);
    return `${getAuthCacheScope()}:task-page:${currentTaskDateKey()}:${period}:${completionFilter}:${limit}:${offset}`;
}

async function fetchTaskPeriod(
    period: 'PAST' | 'FUTURE',
    limit?: number,
    offset = 0,
    completed?: boolean,
): Promise<Task[]> {
    const params = new URLSearchParams({ period });
    if (completed !== undefined) {
        params.set('completed', String(completed));
    }
    if (limit !== undefined) {
        params.set('limit', String(limit));
        params.set('offset', String(offset));
    }

    const load = () => fetchTaskPageTasks(params, `Failed to fetch ${period.toLowerCase()} tasks`);

    const tasks = limit === undefined
        ? await load()
        : await taskPageBatchCache.get(taskPageBatchCacheKey(period, limit, offset, completed), load);
    return filterDeletedTasks(tasks);
}

async function fetchUndatedTasks(completed?: boolean): Promise<Task[]> {
    const params = new URLSearchParams({ scheduled: 'false' });
    if (completed !== undefined) params.set('completed', String(completed));
    return fetchTaskPageTasks(params, 'Failed to fetch undated tasks');
}

async function fetchTaskPageTasks(params: URLSearchParams, errorMessage: string): Promise<Task[]> {
    const response = await apiFetch(`${TASK_URL}/page?${params.toString()}`, {
        headers: getAuthHeaders(),
    });
    if (!response.ok) throw new Error(errorMessage);

    const responses = await response.json() as TaskPageTaskDto[];
    const tasks = responses.map(({ task, focusHistory }) => {
        setCachedTaskPomodoroStats(task.taskId, focusHistory);
        return { ...task, focusHistory };
    });
    cacheMainTasks(tasks);
    return filterDeletedTasks(tasks);
}

export const taskService = {

    markTasksDeleted(taskIds: string[]): void {
        markTasksDeleted(taskIds);
    },

    restoreTasks(taskIds: string[]): void {
        restoreTasks(taskIds);
    },

    // ============ Task Queries ============

    async getAllMainTasks(forceRefresh = false): Promise<Task[]> {
        const key = mainTasksCacheKey();
        if (forceRefresh) mainTasksCache.invalidate(key);

        const tasks = await mainTasksCache.get(key, async () => {
            const response = await apiFetch(`${TASK_URL}/main`, {
                headers: getAuthHeaders(),
            });
            if (!response.ok) {
                throw new Error('Failed to fetch all tasks');
            }
            return await response.json() as Task[];
        });
        if (mainTasksCache.getCached(key) === tasks) persistMainTasks(tasks);
        return filterDeletedTasks(tasks);
    },

    getCachedMainTasks(): Task[] | undefined {
        const tasks = mainTasksCache.getStale(mainTasksCacheKey()) ?? readPersistedMainTasks();
        return tasks ? filterDeletedTasks(tasks) : undefined;
    },

    getCachedTodayTasks(): Task[] | undefined {
        const tasks = todayTasksCache.getStale(todayTasksCacheKey());
        return tasks ? filterDeletedTasks(tasks) : undefined;
    },

    cacheMainTasks(tasks: Task[]): void {
        cacheMainTasks(tasks);
        invalidateTaskViewCaches();
    },

    async getTodayTasks(forceRefresh = false): Promise<Task[]> {
        const key = todayTasksCacheKey();
        if (forceRefresh) todayTasksCache.invalidate(key);

        const tasks = await todayTasksCache.get(key, async () => {
            const response = await apiFetch(`${TASK_URL}/today`, {
                headers: getAuthHeaders(),
            });
            if (!response.ok) {
                throw new Error('Failed to fetch today tasks');
            }
            return response.json() as Promise<Task[]>;
        });
        return filterDeletedTasks(tasks);
    },

    /** Tasks in the Home day: its date plus the next date's hours before the day-end hour. */
    async getHomeTasksForDate(date: string, dayEndHour = 0, forceRefresh = false): Promise<Task[]> {
        const tailDate = homeDayTailDateKey(date, dayEndHour);
        const [dayTasks, tailTasks] = await Promise.all([
            fetchTasksScheduledOn(date, forceRefresh),
            tailDate ? fetchTasksScheduledOn(tailDate, forceRefresh) : Promise.resolve([] as Task[]),
        ]);
        return filterDeletedTasks([
            ...dayTasks,
            ...tailTasks.filter(task => isInHomeDay(task.scheduledPerformDateTime, date, dayEndHour)),
        ]);
    },

    async getHomeTaskSnapshot(displayDate: string, dayEndHour = 0, forceRefresh = false): Promise<Task[]> {
        const olderKey = homeOlderTasksCacheKey();
        if (forceRefresh) homeOlderTasksCache.invalidate(olderKey);
        const dayTasksPromise = this.getHomeTasksForDate(displayDate, dayEndHour, forceRefresh);
        const [dayTasks, older] = await Promise.all([
            dayTasksPromise,
            homeOlderTasksCache.get(olderKey, async () => {
                const response = await apiFetch(`${TASK_URL}?period=PAST&completed=false`, {
                    headers: getAuthHeaders(),
                });
                if (!response.ok) throw new Error('Failed to fetch older tasks');
                return response.json() as Promise<Task[]>;
            }),
        ]);
        const dayTaskIds = new Set(dayTasks.map(task => task.taskId));
        return filterDeletedTasks([
            ...dayTasks,
            ...older.filter(task => !dayTaskIds.has(task.taskId)),
        ]);
    },

    async getTaskPageInitialSnapshot(
        batchSize = TASK_PAGE_BATCH_SIZE,
        completed?: boolean,
        forceRefresh = false,
    ): Promise<TaskPageInitialSnapshot> {
        const completionFilter = completed === undefined ? 'all' : String(completed);
        const now = new Date();
        const calendarDate = dateKey(now);
        const dayEndHour = getRuntimeUserPreference('homeDayEndHour');
        const displayDate = dateKey(getHomeDisplayDate(now, dayEndHour));
        // After midnight this is the calendar date; before it, the next morning's hours that still
        // belong to Today, so Today matches Home even when the Coming up batch stops short of them.
        const tailDate = homeDayTailDateKey(displayDate, dayEndHour);
        const cacheKey = `${getAuthCacheScope()}:task-page-initial:${calendarDate}:${displayDate}:${completionFilter}:${batchSize}`;
        if (forceRefresh) {
            taskPageInitialCache.invalidate(cacheKey);
            invalidateTodayTasksCache();
            taskPageBatchCache.clear();
        }

        const snapshot = await taskPageInitialCache.get(cacheKey, async () => {
            const [today, calendarToday, future, past, undated] = await Promise.all([
                fetchTaskPageTasks(new URLSearchParams({ date: displayDate }), 'Failed to fetch display-day tasks'),
                tailDate
                    ? fetchTaskPageTasks(new URLSearchParams({ date: tailDate }), 'Failed to fetch calendar-day tasks')
                    : Promise.resolve([] as Task[]),
                fetchTaskPeriod('FUTURE', batchSize + 1, 0, completed),
                fetchTaskPeriod('PAST', batchSize + 1, 0, completed),
                fetchUndatedTasks(completed),
            ]);
            return {
                tasks: [...new Map([
                    ...today,
                    ...calendarToday,
                    ...future.slice(0, batchSize),
                    ...past.slice(0, batchSize),
                    ...undated,
                ].map(task => [task.taskId, task] as const)).values()],
                hasMoreFutureTasks: future.length > batchSize,
                hasMorePastTasks: past.length > batchSize,
            };
        });
        return {
            ...snapshot,
            tasks: filterDeletedTasks(snapshot.tasks),
        };
    },

    async reorderTasks(taskIds: string[]): Promise<Task[]> {
        const response = await apiFetch(`${TASK_URL}/order`, {
            method: 'PUT',
            body: JSON.stringify({ taskIds }),
            headers: {
                'Content-Type': 'application/json; charset=UTF-8',
                ...getAuthHeaders(),
            },
        });
        if (!response.ok) {
            throw new Error('Failed to reorder tasks');
        }
        const tasks = await response.json() as Task[];
        const currentTasks = getMainTasksSnapshotForMutation();
        if (currentTasks) {
            const updatedById = new Map(tasks.map(task => [task.taskId, task]));
            setMainTasksSnapshot(currentTasks
                .map(task => updatedById.get(task.taskId) ?? task)
                .sort((first, second) => first.displayOrder - second.displayOrder));
        }
        invalidateTaskViewCaches();
        return filterDeletedTasks(tasks);
    },

    async getPastTasks(limit?: number, offset = 0, completed?: boolean): Promise<Task[]> {
        return fetchTaskPeriod('PAST', limit, offset, completed);
    },

    async getFutureTasks(limit?: number, offset = 0, completed?: boolean): Promise<Task[]> {
        return fetchTaskPeriod('FUTURE', limit, offset, completed);
    },

    async getHighestPriorityTask(): Promise<Task> {
        const response = await apiFetch(`${TASK_URL}/highest-priority`, {
            headers: getAuthHeaders(),
        });
        if (!response.ok) {
            throw new Error('Failed to fetch highest priority task');
        }
        const task = await response.json() as Task;
        if (isDeletedTask(task.taskId)) throw new Error('Failed to fetch highest priority task');
        return task;
    },

    async getSubtasks(taskId: string): Promise<Task[]> {
        const subtasks = await loadTaskSubtasks(taskId, async () => {
            const response = await apiFetch(`${TASK_URL}/${taskId}/subtasks`, {
                headers: getAuthHeaders(),
            });
            if (!response.ok) {
                throw new Error('Failed to fetch subtasks');
            }
            return response.json() as Promise<Task[]>;
        });
        return filterDeletedTasks(subtasks);
    },

    async getTaskDetails(task: Task) {
        if (isDeletedTask(task.taskId)) throw new Error('Failed to fetch task details');

        const cached = getCachedTaskDetails(task.taskId);
        if (cached) {
            // The related fields are still warm, but keep the core task in
            // sync with the list that currently owns the row.
            if (cached.task !== task) {
                const updated = { ...cached, task, subtasks: filterDeletedTasks(cached.subtasks) };
                setCachedTaskDetails(task.taskId, updated);
                return updated;
            }
            return {
                ...cached,
                subtasks: filterDeletedTasks(cached.subtasks),
            };
        }

        const details = await loadTaskDetails(task.taskId, async () => {
            // The task list already tells us whether this task belongs to a
            // series. Avoid asking the task endpoint to rediscover that fact
            // for ordinary tasks, and use the series endpoint directly when
            // recurrence does exist.
            const subtasksPromise = this.getSubtasks(task.taskId);
            const taskSeriesPromise = task.taskSeriesId
                ? this.getTaskSeries(task.taskId, task.taskSeriesId)
                : Promise.resolve(null);
            const [subtasks, taskSeries] = await Promise.all([subtasksPromise, taskSeriesPromise]);
            return { task, subtasks, taskSeries };
        });

        if (isDeletedTask(task.taskId)) throw new Error('Failed to fetch task details');

        if (details.task !== task) {
            const updated = { ...details, task, subtasks: filterDeletedTasks(details.subtasks) };
            setCachedTaskDetails(task.taskId, updated);
            return updated;
        }
        return { ...details, subtasks: filterDeletedTasks(details.subtasks) };
    },

    async getPomodoroStats(taskId: string, signal?: AbortSignal): Promise<TaskPomodoroStats> {
        const response = await apiFetch(`${TASK_URL}/${taskId}/pomodoro-stats`, {
            headers: getAuthHeaders(),
            signal,
        });
        if (!response.ok) {
            throw new Error('Failed to fetch Pomodoro stats');
        }
        return response.json();
    },

    async getTodayFocusSummary(date: string): Promise<TodayFocusSummary> {
        const response = await apiFetch(`${TASK_URL}/focus-today?date=${encodeURIComponent(date)}`, {
            headers: getAuthHeaders(),
        });
        if (!response.ok) {
            throw new Error('Failed to fetch today focus summary');
        }
        return response.json();
    },

    // ============ Task Mutations ============

    async createTask(task: TaskToCreate): Promise<Task> {
        const response = await apiFetch(`${TASK_URL}`, {
            method: 'POST',
            body: JSON.stringify({
                name: task.name,
                description: task.description,
                scheduledPerformDateTime: task.scheduledPerformDateTime,
                reminderMinutesBefore: task.reminderMinutesBefore,
                tag: task.tag,
                importance: task.importance,
                parentId: task.parentId,
                mentalThreadId: task.mentalThreadId,
                projectId: task.projectId,
                checkpointId: task.checkpointId,
                calendarId: task.calendarId,
                recurrenceFrequency: task.recurrenceFrequency,
                recurrenceEndDate: task.recurrenceEndDate,
                recurrenceInterval: task.recurrenceInterval,
                recurrenceUnit: task.recurrenceUnit,
                recurrenceDaysOfWeek: task.recurrenceDaysOfWeek,
                timeZone: task.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
            }),
            headers: {
                'Content-Type': 'application/json; charset=UTF-8',
                ...getAuthHeaders(),
            },
        });

        if (!response.ok) {
            throw new Error('Failed to create task');
        }
        if (task.parentId) {
            invalidateTaskSubtasks(task.parentId);
            invalidateTaskDetails(task.parentId);
        }
        const createdTask = await response.json() as Task;
        if (task.recurrenceFrequency) {
            // A recurring create also materializes future occurrences, so one
            // response cannot represent the complete main-task snapshot.
            invalidateTaskListCaches();
        } else {
            cacheMainTasks([createdTask]);
            invalidateTaskViewCaches();
        }
        return createdTask;
    },

    async moveTasksToParent(taskIds: string[], parentId: string | null): Promise<Task[]> {
        const response = await apiFetch(`${TASK_URL}/parent`, {
            method: 'PUT',
            body: JSON.stringify({ taskIds, parentId }),
            headers: {
                'Content-Type': 'application/json; charset=UTF-8',
                ...getAuthHeaders(),
            },
        });

        if (!response.ok) {
            throw new Error('Failed to move tasks under the parent task');
        }

        const movedTasks = await response.json() as Task[];
        // The request can change either side of an existing parent relationship,
        // so no individual subtask/detail cache can be trusted after it returns.
        clearTaskSubtasksCache();
        clearTaskDetailsCache();
        invalidateTaskListCaches();
        invalidateResource('tasks');
        return movedTasks;
    },

    async updateTask(taskId: string, updates: TaskUpdate, { notifyResource = true }: TaskUpdateOptions = {}): Promise<Task> {
        const response = await apiFetch(`${TASK_URL}/${taskId}`, {
            method: 'PATCH',
            body: JSON.stringify(updates),
            headers: {
                'Content-Type': 'application/json; charset=UTF-8',
                ...getAuthHeaders(),
            },
        });

        if (!response.ok) {
            throw new Error('Failed to update task');
        }
        const updatedTask = await response.json() as Task;
        const cachedDetails = getCachedTaskDetails(taskId);
        if (cachedDetails) setCachedTaskDetails(taskId, { ...cachedDetails, task: updatedTask });
        invalidateTaskPomodoroStats(taskId);
        cacheMainTasks([updatedTask]);
        invalidateTaskViewCaches();
        if (updates.completed !== undefined || updates.scheduledPerformDateTime !== undefined) {
            if (notifyResource) invalidateResource('tasks');
            if (updatedTask.statLinked) invalidateResource('stats', 'task');
        }
        if ('projectId' in updates) invalidateResource('projects');
        return updatedTask;
    },

    async getTask(taskId: string): Promise<Task> {
        const response = await apiFetch(`${TASK_URL}/${taskId}`, {
            headers: getAuthHeaders(),
        });
        if (!response.ok) {
            throw new Error('Failed to fetch task');
        }
        const task = await response.json() as Task;
        if (task.skipped || isDeletedTask(task.taskId)) throw new Error('Failed to fetch task');
        return task;
    },

    async getTaskSeries(taskId: string, seriesId?: string | null): Promise<TaskSeries | null> {
        return loadTaskSeries(taskId, async () => {
            const url = seriesId
                ? `${TASK_SERIES_URL}/${seriesId}`
                : `${TASK_URL}/${taskId}/recurrence`;
            const response = await apiFetch(url, {
                headers: getAuthHeaders(),
            });
            if (response.status === 404) return null;
            if (!response.ok) {
                throw new Error('Failed to fetch task recurrence');
            }
            return response.json() as Promise<TaskSeries>;
        });
    },

    async startTaskRecurrence(taskId: string, recurrence: TaskRecurrenceDraft, repeatSubtasks = false): Promise<TaskSeries> {
        const response = await apiFetch(`${TASK_URL}/${taskId}/recurrence`, {
            method: 'POST',
            body: JSON.stringify({ ...recurrence, repeatSubtasks }),
            headers: {
                'Content-Type': 'application/json; charset=UTF-8',
                ...getAuthHeaders(),
            },
        });
        if (!response.ok) {
            throw new Error('Failed to start task recurrence');
        }
        const series = await response.json() as TaskSeries;
        setCachedTaskSeries(taskId, series);
        const cachedDetails = getCachedTaskDetails(taskId);
        if (cachedDetails) setCachedTaskDetails(taskId, { ...cachedDetails, taskSeries: series });
        invalidateTaskListCaches();
        invalidateResource('tasks');
        if (series.statLinked) invalidateResource('stats', 'task');
        return series;
    },

    async updateTaskSeries(
        seriesId: string,
        recurrence: TaskRecurrenceDraft,
        active?: boolean,
        repeatSubtasks?: boolean,
        startDateTime?: string,
    ): Promise<TaskSeries> {
        const response = await apiFetch(`${TASK_SERIES_URL}/${seriesId}`, {
            method: 'PATCH',
            // An empty list clears chosen weekdays; leaving it out would keep the old ones.
            body: JSON.stringify({ ...recurrence, recurrenceDaysOfWeek: recurrence.recurrenceDaysOfWeek ?? [],
                ...(active === undefined ? {} : { active }),
                ...(repeatSubtasks === undefined ? {} : { repeatSubtasks }),
                ...(startDateTime === undefined ? {} : { startDateTime }) }),
            headers: {
                'Content-Type': 'application/json; charset=UTF-8',
                ...getAuthHeaders(),
            },
        });
        if (!response.ok) {
            throw new Error('Failed to update task recurrence');
        }
        clearTaskSeriesCache();
        clearTaskDetailsCache();
        invalidateTaskListCaches();
        invalidateResource('tasks');
        const updatedSeries = await response.json() as TaskSeries;
        if (updatedSeries.statLinked) invalidateResource('stats', 'task');
        return updatedSeries;
    },

    async updateTaskSeriesImportance(seriesId: string, importance: number): Promise<TaskSeries> {
        const response = await apiFetch(`${TASK_SERIES_URL}/${seriesId}/importance`, {
            method: 'PATCH',
            body: JSON.stringify({ importance }),
            headers: {
                'Content-Type': 'application/json; charset=UTF-8',
                ...getAuthHeaders(),
            },
        });
        if (!response.ok) {
            throw new Error('Failed to update task series priority');
        }
        const updatedSeries = await response.json() as TaskSeries;
        clearTaskSeriesCache();
        clearTaskDetailsCache();
        invalidateTaskListCaches();
        invalidateResource('tasks');
        return updatedSeries;
    },

    /** Sets the reminder of every upcoming occurrence of the series; null turns it off. */
    async updateTaskSeriesReminder(seriesId: string, reminderMinutesBefore: number | null): Promise<TaskSeries> {
        const response = await apiFetch(`${TASK_SERIES_URL}/${seriesId}/reminder`, {
            method: 'PATCH',
            body: JSON.stringify({ reminderMinutesBefore }),
            headers: {
                'Content-Type': 'application/json; charset=UTF-8',
                ...getAuthHeaders(),
            },
        });
        if (!response.ok) {
            throw new Error('Failed to update the series reminder');
        }
        const updatedSeries = await response.json() as TaskSeries;
        clearTaskSeriesCache();
        clearTaskDetailsCache();
        invalidateTaskListCaches();
        invalidateResource('tasks');
        return updatedSeries;
    },

    async stopTaskSeries(seriesId: string): Promise<void> {
        const response = await apiFetch(`${TASK_SERIES_URL}/${seriesId}`, {
            method: 'DELETE',
            headers: getAuthHeaders(),
        });
        if (!response.ok) {
            throw new Error('Failed to stop task recurrence');
        }
        clearTaskSeriesCache();
        clearTaskDetailsCache();
        invalidateTaskListCaches();
        invalidateResource('tasks');
    },

    async toggleTaskCompletion(
        taskId: string,
        completed?: boolean,
        options?: TaskUpdateOptions,
    ): Promise<Task> {
        const nextCompleted = completed ?? !(await this.getTask(taskId)).completed;
        return this.updateTask(taskId, { completed: nextCompleted }, options);
    },

    async updateDescription(taskId: string, description: string): Promise<Task> {
        return this.updateTask(taskId, { description });
    },

    async deleteTask(taskId: string, { notifyResource = true }: DeleteTaskOptions = {}): Promise<TaskDeletionReceipt | null> {
        markTasksDeleted([taskId]);
        let response: Response;
        try {
            response = await apiFetch(`${TASK_URL}/${taskId}`, {
                method: 'DELETE',
                headers: getAuthHeaders(),
            });
            if (!response.ok) {
                throw new Error('Failed to delete task');
            }
        } catch (error) {
            restoreTasks([taskId]);
            throw error;
        }

        const receipt = await readTaskDeletionReceipt(response);
        try {
            if (receipt) markTasksDeleted(receipt.taskIds);
            invalidateTaskPomodoroStats(taskId);
            invalidateTaskListCaches();
            invalidateResource('stats', 'task');
            if (notifyResource) invalidateResource('tasks');
        } catch (error) {
            console.error('Task was deleted but local task caches could not be refreshed:', error);
        }
        return receipt;
    },

    async deleteTaskOccurrence(taskId: string, { notifyResource = true }: DeleteTaskOptions = {}): Promise<TaskDeletionReceipt | null> {
        markTasksDeleted([taskId]);
        let response: Response;
        try {
            response = await apiFetch(`${TASK_URL}/${taskId}/occurrence`, {
                method: 'DELETE',
                headers: getAuthHeaders(),
            });
            if (!response.ok) {
                throw new Error('Failed to delete task occurrence');
            }
        } catch (error) {
            restoreTasks([taskId]);
            throw error;
        }

        const receipt = await readTaskDeletionReceipt(response);
        try {
            if (receipt) markTasksDeleted(receipt.taskIds);
            invalidateTaskPomodoroStats(taskId);
            invalidateTaskListCaches();
            invalidateResource('stats', 'task');
            if (notifyResource) invalidateResource('tasks');
        } catch (error) {
            console.error('Task occurrence was deleted but local task caches could not be refreshed:', error);
        }
        return receipt;
    },

    async deleteTaskFutureOccurrences(taskId: string, { notifyResource = true }: DeleteTaskOptions = {}): Promise<TaskDeletionReceipt | null> {
        const response = await apiFetch(`${TASK_URL}/${taskId}/future-occurrences`, {
            method: 'DELETE',
            headers: getAuthHeaders(),
        });
        if (!response.ok) {
            throw new Error('Failed to delete future task occurrences');
        }

        const receipt = await readTaskDeletionReceipt(response);
        try {
            if (receipt) {
                markTasksDeleted(receipt.taskIds);
                receipt.taskIds.forEach(invalidateTaskPomodoroStats);
            }
            invalidateTaskListCaches();
            clearTaskSeriesCache();
            invalidateResource('stats', 'task');
            if (notifyResource) invalidateResource('tasks');
        } catch (error) {
            console.error('Future task occurrences were deleted but local task caches could not be refreshed:', error);
        }
        return receipt;
    },

    async deleteTaskInstance(
        task: Pick<Task, 'taskId' | 'taskSeriesId'>,
        options: DeleteTaskOptions = {},
    ): Promise<TaskDeletionReceipt | null> {
        if (task.taskSeriesId) {
            return this.deleteTaskOccurrence(task.taskId, options);
        }
        return this.deleteTask(task.taskId, options);
    },

    async restoreTaskDeletion(
        receipt: TaskDeletionReceipt,
        { notifyResource = true }: RestoreTaskDeletionOptions = {},
    ): Promise<void> {
        const response = await apiFetch(`${TASK_URL}/deletions/restore`, {
            method: 'POST',
            body: JSON.stringify(receipt),
            headers: {
                'Content-Type': 'application/json; charset=UTF-8',
                ...getAuthHeaders(),
            },
        });
        if (!response.ok) {
            throw new Error('Failed to undo task deletion');
        }

        restoreTasks(receipt.taskIds);
        receipt.taskIds.forEach(invalidateTaskPomodoroStats);
        invalidateTaskListCaches();
        clearTaskSeriesCache();
        clearTaskDetailsCache();
        invalidateResource('stats', 'task');
        if (notifyResource) invalidateResource('tasks');
    },

    clearCache(): void {
        clearTaskDataCaches();
        deletedTaskIdsByScope.delete(getAuthCacheScope());
    },

    // ============ Session Operations ============

    async startSession(taskId: string): Promise<void> {
        const response = await apiFetch(`${SESSION_URL}/start/${taskId}`, {
            method: 'POST',
            headers: getAuthHeaders(),
        });
        if (!response.ok) {
            throw new Error('Failed to start session');
        }
        invalidatePomodoroData(taskId);
    },

    async pauseSession(taskId: string): Promise<void> {
        const response = await apiFetch(`${SESSION_URL}/pause/${taskId}`, {
            method: 'POST',
            headers: getAuthHeaders(),
        });
        if (!response.ok) {
            throw new Error('Failed to pause session');
        }
        invalidatePomodoroData(taskId);
    },

    async unpauseSession(taskId: string): Promise<void> {
        const response = await apiFetch(`${SESSION_URL}/unpause/${taskId}`, {
            method: 'POST',
            headers: getAuthHeaders(),
        });
        if (!response.ok) {
            throw new Error('Failed to unpause session');
        }
        invalidatePomodoroData(taskId);
    },

    async endSession(taskId: string): Promise<void> {
        const response = await apiFetch(`${SESSION_URL}/end/${taskId}`, {
            method: 'POST',
            headers: getAuthHeaders(),
        });
        if (!response.ok) {
            throw new Error('Failed to end session');
        }
        invalidatePomodoroData(taskId);
    },

    // ============ Pomodoro Operations ============

    async startPomodoro(
        taskId: string,
        focusDuration: number,
        shortBreakDuration: number,
        longBreakDuration: number,
        numFocuses: number,
        longBreakCooldown: number,
        secondsMode: boolean
    ): Promise<void> {
        const response = await apiFetch(`${POMODORO_URL}/start`, {
            method: 'POST',
            body: JSON.stringify({
                taskId,
                focusDuration,
                shortBreakDuration,
                longBreakDuration,
                numFocuses,
                longBreakCooldown,
                secondsMode,
            }),
            headers: {
                'Content-Type': 'application/json; charset=UTF-8',
                ...getAuthHeaders(),
            },
        });

        if (!response.ok) {
            throw new Error('Failed to start pomodoro');
        }
        invalidatePomodoroData(taskId);
        console.log("Started Pomodoro.");
    },

    async endPomodoro(taskId: string): Promise<PomodoroStatus> {
        const response = await apiFetch(`${POMODORO_URL}/end/${taskId}`, {
            method: 'POST',
            headers: getAuthHeaders(),
        });
        if (!response.ok) {
            throw new Error('Failed to end pomodoro');
        }
        invalidatePomodoroData(taskId);
        console.log("Ended Pomodoro.");
        return response.json();
    },

    async startNextPomodoroPhase(taskId: string): Promise<void> {
        const response = await apiFetch(`${POMODORO_URL}/phase/start/${taskId}`, {
            method: 'POST',
            headers: getAuthHeaders(),
        });
        if (!response.ok) {
            throw new Error('Failed to start the next Pomodoro phase');
        }
        invalidatePomodoroData(taskId);
    },

    async finishPomodoroBreak(taskId: string): Promise<void> {
        const response = await apiFetch(`${POMODORO_URL}/phase/finish-break/${taskId}`, {
            method: 'POST',
            headers: getAuthHeaders(),
        });
        if (!response.ok) {
            throw new Error('Failed to end the Pomodoro break');
        }
        invalidatePomodoroData(taskId);
    },

    async startPomodoroBreak(taskId: string): Promise<void> {
        const response = await apiFetch(`${POMODORO_URL}/phase/start-break/${taskId}`, {
            method: 'POST',
            headers: getAuthHeaders(),
        });
        if (!response.ok) {
            throw new Error('Failed to start the Pomodoro break');
        }
        invalidatePomodoroData(taskId);
    },

    async adjustPomodoroTime(taskId: string, adjustment: {
        pomodoroId: string;
        phase: PomodoroPhase;
        currentFocusNumber: number;
        deltaSeconds: number;
    }): Promise<PomodoroStatus> {
        const response = await apiFetch(`${POMODORO_URL}/phase/adjust-time/${taskId}`, {
            method: 'POST',
            body: JSON.stringify(adjustment),
            headers: {
                'Content-Type': 'application/json; charset=UTF-8',
                ...getAuthHeaders(),
            },
        });
        if (!response.ok) {
            if (response.status === 409) throw new PomodoroAdjustmentConflictError();
            throw new Error('Failed to adjust Pomodoro time');
        }
        invalidatePomodoroData(taskId);
        return response.json();
    },

    // Returns the current user's active pomodoro, or null if none is running.
    async getActivePomodoro(): Promise<PomodoroStatus | null> {
        const response = await apiFetch(`${POMODORO_URL}/status`, {
            headers: getAuthHeaders(),
        });
        if (response.status === 204) return null;
        if (!response.ok) throw new Error(`Failed to fetch active pomodoro (${response.status})`);
        return response.json();
    },
};
