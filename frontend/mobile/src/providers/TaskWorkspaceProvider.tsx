import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import type { HeldCompletions } from '../../../shared/settlingCompletions';
import { keepUnchanged } from '../../../shared/keepUnchanged';
import { RowsMovingContext } from '@/components/tasks/RowMotion';
import { useSettlingCompletions } from '@/hooks/useSettlingCompletions';
import { playAudioFeedback } from '@/lib/audioFeedback';
import { displayDayDate, displayDayTailDate, localDate, nextDisplayDayBoundary, taskBucket } from '@/lib/date';
import { reportError } from '@/lib/errors';
import { animateLayout } from '@/lib/motion';
import { PendingCompletions } from '@/lib/pendingCompletions';
import { subscribeToResourceInvalidation } from '@/lib/resourceInvalidation';
import { readTaskWorkspaceSnapshot, removeTaskWorkspaceSnapshot, writeTaskWorkspaceSnapshot } from '@/lib/taskWorkspaceSnapshot';
import { api, TASK_PAGE_BATCH_SIZE } from '@/services/api';
import type { Task, TaskGroup } from '@/types/models';
import { useAuth } from './AuthProvider';
import { usePreferences } from './PreferencesProvider';

type TaskWorkspaceValue = {
  displayDayKey: string;
  allTasks: Task[];
  todayTasks: Task[];
  futureTasks: Task[];
  pastTasks: Task[];
  undatedTasks: Task[];
  groups: TaskGroup[];
  loading: boolean;
  ready: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  hasMoreFutureTasks: boolean;
  hasMorePastTasks: boolean;
  loadMoreFutureTasks: () => Promise<void>;
  loadMorePastTasks: () => Promise<void>;
  addTask: (task: Task) => void;
  updateTask: (task: Task) => void;
  removeTask: (taskId: string) => void;
  /** Tasks whose completion just changed, which keep their place for a moment. */
  heldCompletions: HeldCompletions;
  /** Shows the change and plays its sound at once, then saves; a failed save is undone and rethrown. */
  setTasksCompleted: (taskIds: string[], completed: boolean, onRowsReleased?: () => void) => Promise<void>;
  /** Like `setTasksCompleted`, for the opposite of the task's current state. */
  toggleTaskCompletion: (taskId: string) => Promise<void>;
  moveTask: (taskId: string, direction: 'up' | 'down') => Promise<void>;
  reorderTasks: (taskIds: string[]) => Promise<void>;
  moveTasksToToday: (taskIds: string[]) => Promise<void>;
  moveTasksToDate: (taskIds: string[], scheduledPerformDateTime: string) => Promise<void>;
  createGroup: (name: string, taskIds: string[]) => Promise<TaskGroup>;
  renameGroup: (groupId: string, name: string) => Promise<TaskGroup>;
  replaceGroupTasks: (groupId: string, taskIds: string[]) => Promise<TaskGroup>;
  deleteGroup: (groupId: string) => Promise<void>;
};

const TaskWorkspaceContext = createContext<TaskWorkspaceValue | null>(null);

function replaceTask(tasks: Task[], updated: Task): Task[] {
  return tasks.map(task => task.taskId === updated.taskId ? updated : task);
}

function appendUniqueTasks(current: Task[], additions: Task[]): Task[] {
  const knownTaskIds = new Set(current.map(task => task.taskId));
  const uniqueAdditions = additions.filter(task => !knownTaskIds.has(task.taskId));
  return uniqueAdditions.length > 0 ? [...current, ...uniqueAdditions] : current;
}

function usableGroups(taskGroups: TaskGroup[], tasks?: Task[]): TaskGroup[] {
  return taskGroups
    .map(group => {
      const taskIds = group.taskIds;
      const linkedToMentalThread = Boolean(group.linkedToMentalThread)
        || Boolean(tasks?.some(task => taskIds.includes(task.taskId) && task.mentalThreadId));
      return { ...group, taskIds, linkedToMentalThread };
    })
    .filter(group => group.taskIds.length >= 2 || group.linkedToMentalThread);
}

type TaskDateUpdate = { task: Task; scheduledPerformDateTime: string };

function orderWithTasksAtEndOfToday(
  tasks: Task[],
  movedTaskIds: string[],
  displayDayKey: string,
  endHour: number,
): string[] {
  const movedTaskIdSet = new Set(movedTaskIds);
  const moved = tasks.map(task => task.taskId).filter(taskId => movedTaskIdSet.has(taskId));
  const remaining = tasks.map(task => task.taskId).filter(taskId => !movedTaskIdSet.has(taskId));
  let lastTodayIndex = -1;
  tasks.forEach(task => {
    if (!movedTaskIdSet.has(task.taskId) && taskBucket(task, displayDayKey, endHour) === 'today') {
      lastTodayIndex = remaining.indexOf(task.taskId);
    }
  });
  if (lastTodayIndex === -1) return [...remaining, ...moved];
  remaining.splice(lastTodayIndex + 1, 0, ...moved);
  return remaining;
}

export function TaskWorkspaceProvider({ children }: PropsWithChildren) {
  const { isAuthenticated, user } = useAuth();
  const userId = user?.id;
  const { showCompletedTasks, homeDayEndHour, homeDayEndHourReady } = usePreferences();
  const [clock, setClock] = useState(() => new Date());
  const displayDayKey = localDate(displayDayDate(clock, homeDayEndHour));
  const [allTasks, setAllTasks] = useState<Task[]>([]);
  const allTasksRef = useRef<Task[]>([]);
  const [groups, setGroups] = useState<TaskGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMoreFutureTasks, setHasMoreFutureTasks] = useState(false);
  const [hasMorePastTasks, setHasMorePastTasks] = useState(false);
  const loadedAtRef = useRef(0);
  const requestRef = useRef<Promise<void> | null>(null);
  const loadedCompletedFilterRef = useRef<boolean | null>(null);
  const loadedDisplayDayKeyRef = useRef<string | null>(null);
  const loadRef = useRef<(force?: boolean, includeGroups?: boolean) => Promise<void>>(async () => undefined);
  const taskPageQueryVersionRef = useRef(0);
  const futureOffsetRef = useRef(0);
  const pastOffsetRef = useRef(0);
  const futureRequestRef = useRef<Promise<void> | null>(null);
  const pastRequestRef = useRef<Promise<void> | null>(null);
  const reorderVersionRef = useRef(0);
  const { heldCompletions, rowsMoving, holdCompletions } = useSettlingCompletions();
  const pendingCompletionsRef = useRef(new PendingCompletions());
  const completionSavesRef = useRef(new Map<string, { latest: number; queue: Promise<void>; confirmed: boolean }>());
  const reorderSaveQueueRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    allTasksRef.current = allTasks;
  }, [allTasks]);

  // Opens with the device's last copy; the server's answer replaces it as soon as it comes.
  useEffect(() => {
    if (!userId) return;
    let active = true;
    void readTaskWorkspaceSnapshot(userId).then(snapshot => {
      if (!active || !snapshot || loadedAtRef.current > 0 || allTasksRef.current.length > 0) return;
      allTasksRef.current = snapshot.tasks;
      setAllTasks(snapshot.tasks);
      setGroups(snapshot.groups);
      setReady(true);
    });
    return () => { active = false; };
  }, [userId]);

  // Kept only once the server has answered, so a copy never outlives what it was built from.
  useEffect(() => {
    if (!userId || loadedAtRef.current === 0) return;
    const timer = setTimeout(() => writeTaskWorkspaceSnapshot(userId, { tasks: allTasks, groups }), 1000);
    return () => clearTimeout(timer);
  }, [allTasks, groups, userId]);

  const lastUserIdRef = useRef(userId);
  useEffect(() => {
    if (userId) lastUserIdRef.current = userId;
    else if (lastUserIdRef.current) removeTaskWorkspaceSnapshot(lastUserIdRef.current);
  }, [userId]);

  useEffect(() => {
    const now = new Date();
    const nextBoundary = nextDisplayDayBoundary(now, homeDayEndHour);
    const timeout = setTimeout(() => setClock(new Date()), Math.max(0, nextBoundary.getTime() - now.getTime()) + 25);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') setClock(new Date());
    });
    return () => {
      clearTimeout(timeout);
      subscription.remove();
    };
  }, [displayDayKey, homeDayEndHour]);

  const load = useCallback(async (force = false, includeGroups = true): Promise<void> => {
    if (!isAuthenticated || !homeDayEndHourReady) return;
    if (requestRef.current) {
      await requestRef.current;
      // A preference change during a request needs one fresh page for the new filter or day.
      if (force && (loadedCompletedFilterRef.current !== showCompletedTasks
        || loadedDisplayDayKeyRef.current !== displayDayKey)) {
        await loadRef.current(true, includeGroups);
      }
      return;
    }
    if (!force && loadedAtRef.current > 0) return;

    const queryVersion = ++taskPageQueryVersionRef.current;
    const completedFilter = showCompletedTasks ? undefined : false;
    const request = (async () => {
      setLoading(true);
      setError(null);
      try {
        const tailDate = displayDayTailDate(displayDayKey, homeDayEndHour);
        const [today, calendarToday, future, past, futureProbe, pastProbe, undated, taskGroups, unfinishedPast] = await Promise.all([
          api.tasks.forDate(displayDayKey),
          // The calendar date after midnight, or before midnight the next morning's tasks before the day ends.
          displayDayKey !== localDate() ? api.tasks.today()
            : tailDate ? api.tasks.forDate(tailDate) : Promise.resolve([] as Task[]),
          api.tasks.future(TASK_PAGE_BATCH_SIZE, 0, completedFilter),
          api.tasks.past(TASK_PAGE_BATCH_SIZE, 0, completedFilter),
          api.tasks.future(1, TASK_PAGE_BATCH_SIZE, completedFilter),
          api.tasks.past(1, TASK_PAGE_BATCH_SIZE, completedFilter),
          api.tasks.undated(),
          includeGroups ? api.taskGroups.all() : Promise.resolve(null),
          // Home lists only unfinished leftovers, which a page full of done tasks would push out.
          showCompletedTasks ? api.tasks.past(TASK_PAGE_BATCH_SIZE, 0, false) : Promise.resolve([] as Task[]),
        ]);
        if (queryVersion !== taskPageQueryVersionRef.current) return;
        const tasks = [calendarToday, future, past, unfinishedPast, undated].reduce(appendUniqueTasks, today);
        setAllTasks(current => keepUnchanged(current, pendingCompletionsRef.current.applyTo(tasks, queryVersion)));
        if (taskGroups) setGroups(current => keepUnchanged(current, usableGroups(taskGroups, tasks)));
        futureOffsetRef.current = future.length;
        pastOffsetRef.current = past.length;
        setHasMoreFutureTasks(future.length === TASK_PAGE_BATCH_SIZE && futureProbe.length > 0);
        setHasMorePastTasks(past.length === TASK_PAGE_BATCH_SIZE && pastProbe.length > 0);
        loadedAtRef.current = Date.now();
        loadedCompletedFilterRef.current = showCompletedTasks;
        loadedDisplayDayKeyRef.current = displayDayKey;
        setReady(true);
      } catch (cause) {
        if (queryVersion !== taskPageQueryVersionRef.current) return;
        console.error('Could not load mobile task workspace:', cause);
        setError(reportError('Could not load tasks', cause));
        loadedAtRef.current = 0;
        setReady(true);
      } finally {
        if (queryVersion === taskPageQueryVersionRef.current) setLoading(false);
      }
    })();
    let trackedRequest: Promise<void>;
    trackedRequest = request.finally(() => {
      if (requestRef.current === trackedRequest) requestRef.current = null;
    });
    requestRef.current = trackedRequest;
    await trackedRequest;
  }, [displayDayKey, homeDayEndHour, homeDayEndHourReady, isAuthenticated, showCompletedTasks]);

  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  useEffect(() => {
    if (!isAuthenticated) {
      const resetTimer = setTimeout(() => {
        taskPageQueryVersionRef.current += 1;
        pendingCompletionsRef.current.clear();
        loadedAtRef.current = 0;
        loadedCompletedFilterRef.current = null;
        loadedDisplayDayKeyRef.current = null;
        setAllTasks([]);
        setGroups([]);
        futureOffsetRef.current = 0;
        pastOffsetRef.current = 0;
        setHasMoreFutureTasks(false);
        setHasMorePastTasks(false);
        setReady(false);
        setLoading(false);
        setError(null);
      }, 0);
      return () => clearTimeout(resetTimer);
    }
    void load(true);
  }, [isAuthenticated, load]);

  const refreshGroups = useCallback(async () => {
    try {
      setGroups(usableGroups(await api.taskGroups.all(), allTasksRef.current));
    } catch (cause) {
      console.error('Could not refresh mobile task groups:', cause);
    }
  }, []);

  useEffect(() => subscribeToResourceInvalidation('stats', origin => {
    if (origin === 'stat-group' || origin === 'stat-definition') {
      void refreshGroups();
      return;
    }
    void load(true, origin !== 'stat');
  }), [load, refreshGroups]);

  const refresh = useCallback(async () => {
    // Finish older reads first so a manual refresh cannot reuse data from before a mutation.
    if (requestRef.current) await requestRef.current;
    await load(true);
  }, [load]);

  const loadMore = useCallback(async (period: 'PAST' | 'FUTURE') => {
    const requestReference = period === 'FUTURE' ? futureRequestRef : pastRequestRef;
    const inFlight = requestReference.current;
    if (inFlight) return inFlight;

    const offsetReference = period === 'FUTURE' ? futureOffsetRef : pastOffsetRef;
    const hasMore = period === 'FUTURE' ? hasMoreFutureTasks : hasMorePastTasks;
    if (!hasMore || loading || requestRef.current) return;

    const offset = offsetReference.current;
    const queryVersion = taskPageQueryVersionRef.current;
    const completedFilter = showCompletedTasks ? undefined : false;
    const request = (async () => {
      try {
        const results = period === 'FUTURE'
          ? await api.tasks.future(TASK_PAGE_BATCH_SIZE, offset, completedFilter)
          : await api.tasks.past(TASK_PAGE_BATCH_SIZE, offset, completedFilter);
        if (queryVersion !== taskPageQueryVersionRef.current) return;
        const probe = results.length === TASK_PAGE_BATCH_SIZE
          ? period === 'FUTURE'
            ? await api.tasks.future(1, offset + TASK_PAGE_BATCH_SIZE, completedFilter)
            : await api.tasks.past(1, offset + TASK_PAGE_BATCH_SIZE, completedFilter)
          : [];
        if (queryVersion !== taskPageQueryVersionRef.current) return;
        setAllTasks(previous => appendUniqueTasks(previous, pendingCompletionsRef.current.applyTo(results, queryVersion)));
        offsetReference.current = offset + results.length;
        const hasMore = results.length === TASK_PAGE_BATCH_SIZE && probe.length > 0;
        if (period === 'FUTURE') setHasMoreFutureTasks(hasMore);
        else setHasMorePastTasks(hasMore);
      } catch (cause) {
        console.error(`Could not load more ${period.toLowerCase()} mobile tasks:`, cause);
        throw cause;
      }
    })();
    requestReference.current = request;
    try {
      await request;
    } finally {
      if (requestReference.current === request) requestReference.current = null;
    }
  }, [hasMoreFutureTasks, hasMorePastTasks, loading, showCompletedTasks]);

  const loadMoreFutureTasks = useCallback(() => loadMore('FUTURE'), [loadMore]);
  const loadMorePastTasks = useCallback(() => loadMore('PAST'), [loadMore]);

  const addTask = useCallback((task: Task) => {
    animateLayout();
    setAllTasks(previous => previous.some(item => item.taskId === task.taskId)
      ? replaceTask(previous, task)
      : [task, ...previous]);
  }, []);

  const updateTask = useCallback((task: Task) => {
    animateLayout();
    setAllTasks(previous => replaceTask(previous, task));
  }, []);

  const removeTask = useCallback((taskId: string) => {
    animateLayout();
    setAllTasks(previous => previous.filter(task => task.taskId !== taskId));
    setGroups(previous => usableGroups(previous
      .map(group => ({ ...group, taskIds: group.taskIds.filter(id => id !== taskId) }))));
  }, []);

  /** A reply to another change can predate a completion that is still being saved. */
  const withPendingCompletions = useCallback((tasks: Task[]) => pendingCompletionsRef.current.applyTo(tasks, 0), []);

  const setCompletedLocally = useCallback((completedById: ReadonlyMap<string, boolean>) => {
    const apply = (tasks: Task[]) => tasks.map(task => {
      const completed = completedById.get(task.taskId);
      return completed === undefined || completed === task.completed ? task : { ...task, completed };
    });
    // The next tap reads this, and can come before React re-renders.
    allTasksRef.current = apply(allTasksRef.current);
    setAllTasks(apply);
  }, []);

  const saveCompletion = useCallback(async (taskId: string, completed: boolean, previous: boolean) => {
    const saves = completionSavesRef.current;
    const state = saves.get(taskId) ?? { latest: 0, queue: Promise.resolve(), confirmed: previous };
    saves.set(taskId, state);
    const request = ++state.latest;
    pendingCompletionsRef.current.start(taskId, completed);
    // Taps on one task are saved in order, so the last one is what the server keeps.
    const save = state.queue.then(() => api.tasks.update(taskId, { completed }));
    state.queue = save.then(() => undefined, () => undefined);
    try {
      const updated = await save;
      state.confirmed = updated.completed;
      if (request !== state.latest) return;
      pendingCompletionsRef.current.saved(taskId, taskPageQueryVersionRef.current);
      setAllTasks(current => current.map(task => task.taskId === taskId
        ? { ...task, completed: updated.completed, completionDateTime: updated.completionDateTime }
        : task));
    } catch (cause) {
      if (request === state.latest) {
        pendingCompletionsRef.current.discard(taskId);
        if (state.confirmed !== completed) holdCompletions([taskId], state.confirmed);
        setCompletedLocally(new Map([[taskId, state.confirmed]]));
      }
      throw cause;
    } finally {
      if (request === state.latest) saves.delete(taskId);
    }
  }, [holdCompletions, setCompletedLocally]);

  const setTasksCompleted = useCallback(async (taskIds: string[], completed: boolean, onRowsReleased?: () => void) => {
    const ids = new Set(taskIds);
    const changedIds = allTasksRef.current
      .filter(task => ids.has(task.taskId) && task.completed !== completed)
      .map(task => task.taskId);
    if (changedIds.length === 0) return;
    if (completed) playAudioFeedback('taskCompleted');
    holdCompletions(changedIds, completed, onRowsReleased);
    setCompletedLocally(new Map(changedIds.map(taskId => [taskId, completed])));
    const results = await Promise.allSettled(changedIds.map(taskId => saveCompletion(taskId, completed, !completed)));
    const failure = results.find(result => result.status === 'rejected');
    if (failure) throw failure.reason;
  }, [holdCompletions, saveCompletion, setCompletedLocally]);

  const toggleTaskCompletion = useCallback(async (taskId: string) => {
    const task = allTasksRef.current.find(candidate => candidate.taskId === taskId);
    if (task) await setTasksCompleted([taskId], !task.completed);
  }, [setTasksCompleted]);

  const moveTask = useCallback(async (taskId: string, direction: 'up' | 'down') => {
    const current = allTasks.filter(task => !task.parentId);
    const index = current.findIndex(task => task.taskId === taskId);
    const nextIndex = direction === 'up' ? index - 1 : index + 1;
    if (index < 0 || nextIndex < 0 || nextIndex >= current.length) return;

    const reordered = [...current];
    [reordered[index], reordered[nextIndex]] = [reordered[nextIndex], reordered[index]];
    const reorderedIds = reordered.map(task => task.taskId);
    animateLayout();
    setAllTasks(previous => previous.map(task => {
      const newIndex = reorderedIds.indexOf(task.taskId);
      return newIndex === -1 ? task : { ...task, displayOrder: newIndex };
    }));
    try {
      const saved = withPendingCompletions(await api.tasks.reorder(reorderedIds));
      setAllTasks(previous => previous.map(task => saved.find(item => item.taskId === task.taskId) ?? task));
    } catch (cause) {
      console.error('Could not move mobile task:', cause);
      await load(true);
      throw cause;
    }
  }, [allTasks, load, withPendingCompletions]);

  const reorderTasks = useCallback(async (taskIds: string[]) => {
    const reorderedIds = [...new Set(taskIds)];
    const reorderedIdSet = new Set(reorderedIds);
    const reorderVersion = ++reorderVersionRef.current;
    setAllTasks(previous => {
      const currentRootTasks = previous.filter(task => !task.parentId);
      const orderedRootTasks = reorderedIds
        .map(taskId => currentRootTasks.find(task => task.taskId === taskId))
        .filter((task): task is Task => task !== undefined);
      const remainingRootTasks = currentRootTasks.filter(task => !reorderedIdSet.has(task.taskId));
      const nextRootTasks = [...orderedRootTasks, ...remainingRootTasks];
      const displayOrderById = new Map(nextRootTasks.map((task, index) => [task.taskId, index]));
      const reorderedRootTasksWithOrder = nextRootTasks.map(task => ({
        ...task,
        displayOrder: displayOrderById.get(task.taskId) ?? task.displayOrder,
      }));
      return [...reorderedRootTasksWithOrder, ...previous.filter(task => task.parentId)];
    });

    const save = reorderSaveQueueRef.current
      .catch(() => undefined)
      .then(() => api.tasks.reorder(reorderedIds));
    reorderSaveQueueRef.current = save.then(() => undefined, () => undefined);
    try {
      const saved = withPendingCompletions(await save);
      if (reorderVersion !== reorderVersionRef.current) return;
      setAllTasks(previous => previous.map(task => saved.find(item => item.taskId === task.taskId) ?? task));
    } catch (cause) {
      console.error('Could not reorder mobile tasks:', cause);
      if (reorderVersion === reorderVersionRef.current) await load(true);
      throw cause;
    }
  }, [load, withPendingCompletions]);

  const persistDateUpdates = useCallback(async (updates: TaskDateUpdate[], taskIdsToAppend: string[]) => {
    animateLayout();
    setAllTasks(previous => previous.map(task => {
      const update = updates.find(item => item.task.taskId === task.taskId);
      return update ? { ...task, scheduledPerformDateTime: update.scheduledPerformDateTime } : task;
    }));

    try {
      const saved = await Promise.all(updates.map(update => api.tasks.update(update.task.taskId, {
        scheduledPerformDateTime: update.scheduledPerformDateTime,
      })));
      const savedById = new Map(saved.map(task => [task.taskId, task]));
      setAllTasks(previous => previous.map(task => savedById.get(task.taskId) ?? task));

      if (taskIdsToAppend.length > 0) {
        const orderedIds = orderWithTasksAtEndOfToday(allTasks, taskIdsToAppend, displayDayKey, homeDayEndHour);
        const reordered = withPendingCompletions(await api.tasks.reorder(orderedIds));
        const reorderedById = new Map(reordered.map(task => [task.taskId, task]));
        setAllTasks(previous => previous.map(task => reorderedById.get(task.taskId) ?? task));
      }
    } catch (cause) {
      console.error('Could not move mobile tasks to a new date:', cause);
      await load(true);
      throw cause;
    }
  }, [allTasks, displayDayKey, homeDayEndHour, load, withPendingCompletions]);

  const moveTasksToToday = useCallback(async (taskIds: string[]) => {
    const now = new Date();
    const ids = new Set(taskIds);
    const tasksToMove = allTasks.filter(task => ids.has(task.taskId) && taskBucket(task, displayDayKey, homeDayEndHour) === 'past');
    if (tasksToMove.length === 0) return;

    const updates = tasksToMove.map(task => {
      const date = new Date(task.scheduledPerformDateTime ?? now);
      if (Number.isNaN(date.getTime())) date.setTime(now.getTime());
      const displayDate = displayDayDate(now, homeDayEndHour);
      date.setFullYear(displayDate.getFullYear(), displayDate.getMonth(), displayDate.getDate());
      const pad = (value: number) => String(value).padStart(2, '0');
      return {
        task,
        scheduledPerformDateTime: `${localDate(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}:00`,
      };
    });
    await persistDateUpdates(updates, tasksToMove.map(task => task.taskId));
  }, [allTasks, displayDayKey, homeDayEndHour, persistDateUpdates]);

  const moveTasksToDate = useCallback(async (taskIds: string[], scheduledPerformDateTime: string) => {
    const ids = new Set(taskIds);
    const tasksToMove = allTasks.filter(task => ids.has(task.taskId));
    if (tasksToMove.length === 0) return;

    const target = new Date(scheduledPerformDateTime);
    if (Number.isNaN(target.getTime())) throw new Error('Invalid task date');
    const taskIdsToAppend = localDate(target) === displayDayKey
      ? tasksToMove.filter(task => taskBucket(task, displayDayKey, homeDayEndHour) !== 'today').map(task => task.taskId)
      : [];
    await persistDateUpdates(
      tasksToMove.map(task => ({ task, scheduledPerformDateTime })),
      taskIdsToAppend,
    );
  }, [allTasks, displayDayKey, homeDayEndHour, persistDateUpdates]);

  const createGroup = useCallback(async (name: string, taskIds: string[]) => {
    const created = await api.taskGroups.create(name, taskIds);
    animateLayout();
    setGroups(previous => usableGroups([
      ...previous.map(group => ({ ...group, taskIds: group.taskIds.filter(id => !taskIds.includes(id)) })),
      created,
    ]));
    return created;
  }, []);

  const renameGroup = useCallback(async (groupId: string, name: string) => {
    const updated = await api.taskGroups.rename(groupId, name);
    setGroups(previous => previous.map(group => group.groupId === groupId ? updated : group));
    return updated;
  }, []);

  const replaceGroupTasks = useCallback(async (groupId: string, taskIds: string[]) => {
    const updated = await api.taskGroups.replaceTasks(groupId, taskIds);
    const movedTaskIds = new Set(taskIds);
    animateLayout();
    setGroups(previous => usableGroups(previous.map(group => group.groupId === groupId
      ? updated
      : { ...group, taskIds: group.taskIds.filter(taskId => !movedTaskIds.has(taskId)) })));
    return updated;
  }, []);

  const deleteGroup = useCallback(async (groupId: string) => {
    await api.taskGroups.remove(groupId);
    animateLayout();
    setGroups(previous => previous.filter(group => group.groupId !== groupId));
  }, []);

  const value = useMemo(() => {
    const buckets = allTasks.reduce((result, task) => {
      const bucket = taskBucket(task, displayDayKey, homeDayEndHour);
      if (bucket) result[bucket].push(task);
      return result;
    }, { today: [] as Task[], future: [] as Task[], past: [] as Task[] });
    const undatedTasks = allTasks.filter(task => taskBucket(task, displayDayKey, homeDayEndHour) === null);
    return {
      displayDayKey,
      allTasks,
      todayTasks: buckets.today,
      futureTasks: buckets.future,
      pastTasks: buckets.past,
      undatedTasks,
      groups,
      loading,
      ready,
      error,
      refresh,
      hasMoreFutureTasks,
      hasMorePastTasks,
      loadMoreFutureTasks,
      loadMorePastTasks,
      addTask,
      updateTask,
      removeTask,
      heldCompletions,
      setTasksCompleted,
      toggleTaskCompletion,
      moveTask,
      reorderTasks,
      moveTasksToToday,
      moveTasksToDate,
      createGroup,
      renameGroup,
      replaceGroupTasks,
      deleteGroup,
    };
  }, [addTask, allTasks, createGroup, deleteGroup, displayDayKey, error, homeDayEndHour, groups, hasMoreFutureTasks, hasMorePastTasks, heldCompletions, loadMoreFutureTasks, loadMorePastTasks, loading, moveTask, moveTasksToDate, moveTasksToToday, ready, refresh, removeTask, renameGroup, reorderTasks, replaceGroupTasks, setTasksCompleted, toggleTaskCompletion, updateTask]);

  return (
    <TaskWorkspaceContext.Provider value={value}>
      <RowsMovingContext.Provider value={rowsMoving}>{children}</RowsMovingContext.Provider>
    </TaskWorkspaceContext.Provider>
  );
}

export function useTaskWorkspace(): TaskWorkspaceValue {
  const value = useContext(TaskWorkspaceContext);
  if (!value) throw new Error('useTaskWorkspace must be used inside TaskWorkspaceProvider');
  return value;
}
