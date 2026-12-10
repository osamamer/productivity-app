import { isNormalCalendarEvent } from '../../../../shared/calendarEventKind';
import { compareHomeTaskListItems, orderHomeSchedule } from '../../../../shared/homeTaskOrdering';
import { allDayTasksComplete } from '../../../../shared/dayCompletion';
import { replaceStandIns, settlingTaskIds, standInsForSettling } from '../../../../shared/settlingCompletions';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, unstable_batchedUpdates, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Reanimated, { FadeIn } from 'react-native-reanimated';
import { router, useFocusEffect } from 'expo-router';

import { calendarColorHex } from '@/components/calendar/CalendarControls';
import { HomeSkeleton } from '@/components/home/HomeSkeleton';
import { TaskComposerSheet } from '@/components/tasks/TaskComposerSheet';
import { TaskDetailSheet } from '@/components/tasks/TaskDetailSheet';
import { useBulkTaskDeletion } from '@/components/tasks/useBulkTaskDeletion';
import { TaskBulkDateSheet } from '@/components/tasks/TaskBulkDateSheet';
import { TaskGroupComposerSheet } from '@/components/tasks/TaskGroupComposerSheet';
import { TaskSelectionActionsPopup } from '@/components/tasks/TaskSelectionActionsPopup';
import { TASK_ROW_INSET, TaskRow, type TaskDragLayout } from '@/components/tasks/TaskRow';
import { AllDoneBanner } from '@/components/tasks/AllDoneBanner';
import { RowMotion } from '@/components/tasks/RowMotion';
import { TaskSection } from '@/components/tasks/TaskSection';
import { DraggableTaskGroup } from '@/components/tasks/DraggableTaskGroup';
import { GroupChevron, GroupConnector } from '@/components/tasks/GroupChevron';
import { Collapsible, GroupCollapseContext, useTaskGroupCollapse } from '@/components/ui/Collapsible';
import { MentalStateBadge } from '@/components/mind/MentalStateBadge';
import { AppButton } from '@/components/ui/AppButton';
import { AppText } from '@/components/ui/AppText';
import { Card } from '@/components/ui/Card';
import { ErrorView } from '@/components/ui/StateView';
import { Screen } from '@/components/ui/Screen';
import { SilentPressable } from '@/components/ui/SilentPressable';
import { formatCalendarTime, localDate } from '@/lib/date';
import { datesCoveredByOccurrence, expandCalendarEvent, type CalendarEventOccurrence } from '@/lib/calendarRecurrence';
import { reportError } from '@/lib/errors';
import { animateLayout } from '@/lib/motion';
import { useAsyncData } from '@/hooks/useAsyncData';
import { useAppPopup } from '@/providers/PopupProvider';
import { usePreferences } from '@/providers/PreferencesProvider';
import { useTaskWorkspace } from '@/providers/TaskWorkspaceProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { api, TASK_PAGE_BATCH_SIZE } from '@/services/api';
import { MENTAL_STATE_GOAL_LABELS, type Calendar, type CalendarEvent, type Day, type MentalStateGoal, type Task, type TaskGroup } from '@/types/models';
import { isCurrentMentalState } from '../../../../shared/mentalStateWindow';

interface TodayData { day: Day }

interface TodayEventItem {
  event: CalendarEvent;
  occurrence: CalendarEventOccurrence;
}

type TaskListItem =
  | { kind: 'task'; task: Task }
  | { kind: 'group'; group: TaskGroup; tasks: Task[] };

type DragItemKey = `task:${string}` | `group:${string}`;

interface DragSource {
  kind: 'task' | 'group';
  id: string;
  itemKey: DragItemKey;
  groupId: string | null;
  taskIds: string[];
  height: number;
}

interface DragTarget {
  itemKey: DragItemKey | null;
  edge: 'before' | 'after' | null;
  groupId: string | null;
}

const taskItemKey = (taskId: string): DragItemKey => `task:${taskId}`;
const groupItemKey = (groupId: string): DragItemKey => `group:${groupId}`;
const TASK_LIST_GAP = 10;

interface TodaySnapshot {
  mentalState: string | null;
  mentalStateGoal: MentalStateGoal | null;
}


async function loadTodaySnapshot(): Promise<TodaySnapshot> {
  try {
    const mentalCheckIns = await api.mentalState.history(1);
    const latestMentalCheckIn = mentalCheckIns[0];
    const currentCheckIn = latestMentalCheckIn && isCurrentMentalState(latestMentalCheckIn.recordedAt)
      ? latestMentalCheckIn
      : null;
    return {
      mentalState: currentCheckIn?.state ?? null,
      mentalStateGoal: currentCheckIn?.goal ?? null,
    };
  } catch (reason) {
    console.error('Could not load today mental state:', reason);
    return { mentalState: null, mentalStateGoal: null };
  }
}

function TodaySnapshotCard({ snapshot }: { snapshot: TodaySnapshot | null }) {
  const { colors } = useAppTheme();
  const [savedState, savedGoal] = snapshot?.mentalState?.split(' · ') ?? [];
  const legacyGoal = (Object.entries(MENTAL_STATE_GOAL_LABELS) as [MentalStateGoal, string][])
    .find(([, label]) => label === savedGoal)?.[0] ?? null;
  const mentalState = savedState || null;
  const mentalStateGoal = snapshot?.mentalStateGoal ?? legacyGoal;
  const mentalStateLabel = snapshot === null
    ? 'Checking'
    : mentalState ?? 'Check in';
  const stateColor = mentalState ? colors.text : colors.textMuted;

  return (
    <Card style={[styles.flatCard, styles.snapshotCard]}>
      <AppText variant="label" color="muted" style={styles.snapshotEyebrow}>MENTAL STATE</AppText>
      <SilentPressable
        accessibilityRole="button"
        accessibilityLabel={mentalState
          ? `View current mental state: ${mentalState}${mentalStateGoal ? `, ${MENTAL_STATE_GOAL_LABELS[mentalStateGoal]}` : ''}`
          : 'Check in mental state'}
        onPress={() => router.push('/mental-state')}
        style={({ pressed }) => [styles.snapshotStateRow, pressed && styles.pressed]}>
        <MentalStateBadge state={mentalState} plain />
        <AppText
          variant="heading"
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.78}
          style={[styles.snapshotStateText, { color: stateColor }]}>
          {mentalStateLabel}
        </AppText>
        {mentalStateGoal && (
          <View style={[styles.snapshotGoalPill, { backgroundColor: colors.accentSoft }]}>
            <AppText variant="caption" color="accent">{MENTAL_STATE_GOAL_LABELS[mentalStateGoal]}</AppText>
          </View>
        )}
        <Ionicons name="chevron-forward" size={17} color={colors.textMuted} />
      </SilentPressable>
    </Card>
  );
}

function nearestTarget(
  absoluteY: number,
  candidates: [DragItemKey, Pick<TaskDragLayout, 'top' | 'bottom'>][],
): { itemKey: DragItemKey; edge: 'before' | 'after' } | null {
  const nearest = candidates
    .map(([itemKey, layout]) => {
      const midpoint = (layout.top + layout.bottom) / 2;
      const distance = absoluteY < layout.top
        ? layout.top - absoluteY
        : absoluteY > layout.bottom
          ? absoluteY - layout.bottom
          : 0;
      return { itemKey, edge: absoluteY < midpoint ? 'before' as const : 'after' as const, distance };
    })
    .sort((first, second) => first.distance - second.distance)[0];
  return nearest ?? null;
}

function moveTaskBlock(
  orderedTaskIds: string[],
  sourceTaskIds: string[],
  targetTaskIds: string[],
  edge: 'before' | 'after',
): string[] {
  const sourceSet = new Set(sourceTaskIds);
  const remaining = orderedTaskIds.filter(taskId => !sourceSet.has(taskId));
  const source = orderedTaskIds.filter(taskId => sourceSet.has(taskId));
  const targetIndexes = targetTaskIds
    .map(taskId => remaining.indexOf(taskId))
    .filter(index => index >= 0);
  if (!source.length || !targetIndexes.length) return orderedTaskIds;
  const insertionIndex = edge === 'before'
    ? Math.min(...targetIndexes)
    : Math.max(...targetIndexes) + 1;
  remaining.splice(insertionIndex, 0, ...source);
  return remaining;
}

function previewOffsetsForDrag(
  orderedKeys: DragItemKey[],
  sourceKey: DragItemKey,
  targetKey: DragItemKey,
  edge: 'before' | 'after',
  sourceExtent: number,
): Map<DragItemKey, number> {
  const sourceIndex = orderedKeys.indexOf(sourceKey);
  if (sourceIndex < 0) return new Map();

  const remainingKeys = orderedKeys.filter(key => key !== sourceKey);
  const targetIndex = remainingKeys.indexOf(targetKey);
  if (targetIndex < 0) return new Map();

  const insertionIndex = targetIndex + (edge === 'after' ? 1 : 0);
  if (insertionIndex === sourceIndex) return new Map();

  const offsets = new Map<DragItemKey, number>();
  if (insertionIndex > sourceIndex) {
    orderedKeys.slice(sourceIndex + 1, insertionIndex + 1)
      .forEach(key => offsets.set(key, -sourceExtent));
  } else {
    orderedKeys.slice(insertionIndex, sourceIndex)
      .forEach(key => offsets.set(key, sourceExtent));
  }
  return offsets;
}

/** `tasks` in Home order; a group sits where its earliest task does in `anchorTasks`, as on the web. */
function buildTaskListItems(tasks: Task[], groups: TaskGroup[], anchorTasks: Task[] = tasks): TaskListItem[] {
  const visibleTaskIds = new Set(tasks.map(task => task.taskId));
  const groupByTaskId = new Map<string, TaskGroup>();
  [...groups]
    .map(group => group.linkedToMentalThread || group.taskIds.some(taskId => (
      tasks.some(task => task.taskId === taskId && task.mentalThreadId)
    )) ? { ...group, linkedToMentalThread: true } : group)
    .filter(group => group.taskIds.length >= 2 || group.linkedToMentalThread)
    .sort((first, second) => first.displayOrder - second.displayOrder)
    .forEach(group => group.taskIds.forEach(taskId => {
      if (visibleTaskIds.has(taskId) && !groupByTaskId.has(taskId)) groupByTaskId.set(taskId, group);
    }));

  // Home shows a group with only one task left (one in the list, or one not yet done) as that
  // task alone, like the web; the Tasks tab keeps the group. A group whose tasks are all done stays one.
  const tasksByGroupId = new Map<string, Task[]>();
  tasks.forEach(task => {
    const groupId = groupByTaskId.get(task.taskId)?.groupId;
    if (groupId) tasksByGroupId.set(groupId, [...(tasksByGroupId.get(groupId) ?? []), task]);
  });
  const hiddenTaskIds = new Set<string>();
  tasksByGroupId.forEach(groupTasks => {
    const remaining = groupTasks.filter(task => !task.completed).length;
    if (groupTasks.length > 1 && remaining !== 1) return;
    groupTasks.forEach(task => {
      groupByTaskId.delete(task.taskId);
      // Only the task left shows; the group's done tasks are hidden with it.
      if (task.completed) hiddenTaskIds.add(task.taskId);
    });
  });

  const emittedGroupIds = new Set<string>();
  const rows = tasks.reduce<TaskListItem[]>((items, task) => {
    if (hiddenTaskIds.has(task.taskId)) return items;
    const group = groupByTaskId.get(task.taskId);
    if (!group) {
      items.push({ kind: 'task', task });
    } else if (!emittedGroupIds.has(group.groupId)) {
      emittedGroupIds.add(group.groupId);
      const groupTasks = tasksByGroupId.get(group.groupId) ?? [];
      items.push({
        kind: 'group',
        group,
        tasks: groupTasks,
      });
    }
    return items;
  }, []);

  const anchorIndexByTaskId = new Map(anchorTasks.map((task, index) => [task.taskId, index] as const));
  return rows
    .map((item, index) => {
      const taskIds = item.kind === 'task' ? [item.task.taskId] : item.group.taskIds;
      const anchorIndexes = taskIds
        .map(taskId => anchorIndexByTaskId.get(taskId))
        .filter((taskIndex): taskIndex is number => taskIndex !== undefined);
      return { item, index, anchorIndex: anchorIndexes.length > 0 ? Math.min(...anchorIndexes) : index };
    })
    .sort(compareHomeTaskListItems)
    .map(({ item }) => item);
}

const groupTaskKey = (groupId: string, taskId: string) => `${groupItemKey(groupId)}/${taskId}`;

/** Every row of the list, so a row that the next layout drops can be told apart from one that moves. */
function rowKeys(items: TaskListItem[]): Set<string> {
  return new Set(items.flatMap(item => item.kind === 'task'
    ? [taskItemKey(item.task.taskId)]
    : [groupItemKey(item.group.groupId), ...item.tasks.map(task => groupTaskKey(item.group.groupId, task.taskId))]));
}

function insertAtCompletionBoundary(
  remainingTaskIds: string[],
  movedTaskIds: string[],
  tasks: Task[],
): string[] {
  const taskById = new Map(tasks.map(task => [task.taskId, task]));
  const openTaskIds = remainingTaskIds.filter(taskId => !taskById.get(taskId)?.completed);
  const completedTaskIds = remainingTaskIds.filter(taskId => taskById.get(taskId)?.completed);
  return [...openTaskIds, ...movedTaskIds, ...completedTaskIds];
}

function reorderTaskIdsForCompletion(
  taskIds: string[],
  taskId: string,
  completed: boolean,
  tasks: Task[],
  groups: TaskGroup[],
  homeTaskIds: Set<string>,
): string[] {
  const group = groups.find(candidate => candidate.taskIds.length > 1 && candidate.taskIds.includes(taskId));
  if (!group) {
    return insertAtCompletionBoundary(taskIds.filter(id => id !== taskId), [taskId], tasks);
  }

  const taskIdSet = new Set(taskIds);
  const visibleGroupTaskIds = group.taskIds.filter(groupTaskId => (
    taskIdSet.has(groupTaskId) && (homeTaskIds.has(groupTaskId) || groupTaskId === taskId)
  ));
  if (visibleGroupTaskIds.length < 2) {
    return insertAtCompletionBoundary(taskIds.filter(id => id !== taskId), [taskId], tasks);
  }

  const taskById = new Map(tasks.map(task => [task.taskId, task]));
  const groupTasks = visibleGroupTaskIds.map(groupTaskId => taskById.get(groupTaskId));
  if (groupTasks.some(groupTask => !groupTask)) return taskIds;

  const allCompleted = groupTasks.every(groupTask => (
    groupTask!.taskId === taskId ? completed : groupTask!.completed
  ));
  const allReopened = groupTasks.every(groupTask => (
    groupTask!.taskId === taskId ? !completed : !groupTask!.completed
  ));
  if (!allCompleted && !allReopened) return taskIds;

  const groupTaskIdSet = new Set(visibleGroupTaskIds);
  const groupIdsInOrder = taskIds.filter(id => groupTaskIdSet.has(id));
  if (groupIdsInOrder.length !== visibleGroupTaskIds.length) return taskIds;

  const remainingTaskIds = taskIds.filter(id => !groupTaskIdSet.has(id));
  return insertAtCompletionBoundary(remainingTaskIds, groupIdsInOrder, tasks);
}

function reorderTaskIdsForCompletionChanges(
  taskIds: string[],
  changes: { taskId: string; completed: boolean }[],
  tasks: Task[],
  groups: TaskGroup[],
  homeTaskIds: Set<string>,
): string[] {
  let nextTaskIds = taskIds;
  let nextTasks = tasks;
  changes.forEach(({ taskId, completed }) => {
    nextTaskIds = reorderTaskIdsForCompletion(nextTaskIds, taskId, completed, nextTasks, groups, homeTaskIds);
    nextTasks = nextTasks.map(task => task.taskId === taskId ? { ...task, completed } : task);
  });
  return nextTaskIds;
}

export default function TodayScreen() {
  const { colors } = useAppTheme();
  const { showError } = useAppPopup();
  const { deleteTasks, popup: bulkDeletePopup } = useBulkTaskDeletion();
  const resource = useAsyncData<TodayData>(async () => ({ day: await api.day.today() }), `day:${localDate()}`);
  const eventsResource = useAsyncData<CalendarEvent[]>(() => api.events.all(), 'events');
  const calendarsResource = useAsyncData<Calendar[]>(() => api.calendars.all(), 'calendars');
  // Keyed, so coming back shows the last state at once instead of holding Home for it.
  const snapshotResource = useAsyncData<TodaySnapshot>(loadTodaySnapshot, `mental-state:snapshot:${localDate()}`, true);
  const { reload: reloadSnapshot, revalidate: revalidateSnapshot } = snapshotResource;
  const [pullRefreshing, setPullRefreshing] = useState(false);
  const {
    allTasks,
    displayDayKey,
    todayTasks,
    ready: tasksReady,
    pastTasks,
    hasMorePastTasks,
    loadMorePastTasks,
    groups,
    addTask,
    updateTask: updateTaskInWorkspace,
    removeTask: removeTaskFromWorkspace,
    heldCompletions,
    setTasksCompleted,
    refresh: refreshTasks,
    moveTasksToDate,
    reorderTasks,
    replaceGroupTasks,
  } = useTaskWorkspace();
  const {
    showCompletedTasks,
    hideTodayCompletedTasks,
    showTodaySnapshot,
    showTodayEvents,
    homeDisplayPreferencesReady,
  } = usePreferences();
  const [composerOpen, setComposerOpen] = useState(false);
  const [leftoversExpanded, setLeftoversExpanded] = useState(false);
  const [loadingMoreLeftovers, setLoadingMoreLeftovers] = useState(false);
  const [selected, setSelected] = useState<Task | null>(null);
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>([]);
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const { collapsedGroupIds, movingGroups, toggleGroup } = useTaskGroupCollapse();
  const [groupComposerOpen, setGroupComposerOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<TaskGroup | null>(null);
  const [groupTaskComposer, setGroupTaskComposer] = useState<TaskGroup | null>(null);
  const [bulkDateOpen, setBulkDateOpen] = useState(false);
  const [bulkActionLoading, setBulkActionLoading] = useState(false);
  const [bulkDateSaving, setBulkDateSaving] = useState(false);
  const [dragSource, setDragSource] = useState<DragSource | null>(null);
  const [dragTargetItemKey, setDragTargetItemKey] = useState<DragItemKey | null>(null);
  const [dragTargetEdge, setDragTargetEdge] = useState<'before' | 'after' | null>(null);
  const [dragTargetGroupId, setDragTargetGroupId] = useState<string | null>(null);
  const taskLayoutsRef = useRef(new Map<string, TaskDragLayout>());
  const taskRowRefs = useRef(new Map<string, View>());
  const groupLayoutsRef = useRef(new Map<string, Pick<TaskDragLayout, 'top' | 'bottom'>>());
  const itemLayoutsRef = useRef(new Map<DragItemKey, Pick<TaskDragLayout, 'top' | 'bottom'>>());
  const dragSourceRef = useRef<DragSource | null>(null);
  const groupRefs = useRef(new Map<string, View>());
  const dragTargetRef = useRef<DragTarget>({ itemKey: null, edge: null, groupId: null });

  // Reordering after a save must start from the tasks as they are by then.
  const latestRef = useRef({ allTasks, groups, todayTasks });
  useEffect(() => { latestRef.current = { allTasks, groups, todayTasks }; }, [allTasks, groups, todayTasks]);

  useFocusEffect(useCallback(() => {
    const refreshInterval = setInterval(() => void revalidateSnapshot(), 30_000);
    return () => clearInterval(refreshInterval);
  }, [revalidateSnapshot]));

  function updateTask(updated: Task) {
    updateTaskInWorkspace(updated);
  }

  function removeTask(taskId: string) {
    removeTaskFromWorkspace(taskId);
  }

  function openCreateGroup() {
    setEditingGroup(null);
    setGroupComposerOpen(true);
  }

  function openEditGroup(group: TaskGroup) {
    setEditingGroup(group);
    setGroupComposerOpen(true);
  }

  function closeGroupComposer() {
    setGroupComposerOpen(false);
    setEditingGroup(null);
  }

  const selectedTaskIdSet = useMemo(() => new Set(selectedTaskIds), [selectedTaskIds]);
  const selectedGroupIdSet = useMemo(() => new Set(selectedGroupIds), [selectedGroupIds]);
  const selectedGroupTaskIdSet = useMemo(
    () => new Set(groups.filter(group => selectedGroupIdSet.has(group.groupId)).flatMap(group => group.taskIds)),
    [groups, selectedGroupIdSet],
  );
  const selectedTaskActionIds = useMemo(
    () => [...new Set([...selectedTaskIds, ...selectedGroupTaskIdSet])],
    [selectedGroupTaskIdSet, selectedTaskIds],
  );
  const selectedTasks = useMemo(
    () => allTasks.filter(task => selectedTaskActionIds.includes(task.taskId)),
    [allTasks, selectedTaskActionIds],
  );
  const canGroupSelectedTasks = selectedGroupIds.length === 0 && selectedTaskIds.length >= 2;

  function isLinkedGroup(group: TaskGroup) {
    return group.isStatGroup || group.linkedToMentalThread || group.taskIds.some(taskId => (
      allTasks.some(task => task.taskId === taskId && task.mentalThreadId)
    ));
  }

  function toggleSelection(taskId: string) {
    setSelectedTaskIds(previous => previous.includes(taskId)
      ? previous.filter(id => id !== taskId)
      : [...previous, taskId]);
  }

  function startSelection(taskId: string) {
    setSelectedTaskIds(previous => previous.includes(taskId) ? previous : [...previous, taskId]);
  }

  function toggleGroupSelection(groupId: string) {
    setSelectedGroupIds(previous => previous.includes(groupId)
      ? previous.filter(id => id !== groupId)
      : [...previous, groupId]);
  }

  function clearSelection() {
    setSelectedTaskIds([]);
    setSelectedGroupIds([]);
    setBulkDateOpen(false);
  }

  function resetDrag() {
    dragSourceRef.current = null;
    setDragSource(null);
    setDragTargetItemKey(null);
    setDragTargetEdge(null);
    setDragTargetGroupId(null);
    dragTargetRef.current = { itemKey: null, edge: null, groupId: null };
  }

  function measureDragItems() {
    taskLayoutsRef.current.clear();
    groupLayoutsRef.current.clear();
    itemLayoutsRef.current.clear();
    const rootTaskIds = new Set(listItems.filter(item => item.kind === 'task').map(item => item.task.taskId));
    taskRowRefs.current.forEach((view, visibleTaskId) => {
      view.measureInWindow((left, top, width, height) => {
        const layout = { left, top, width, bottom: top + height };
        taskLayoutsRef.current.set(visibleTaskId, layout);
        if (rootTaskIds.has(visibleTaskId)) itemLayoutsRef.current.set(taskItemKey(visibleTaskId), layout);
      });
    });
    groupRefs.current.forEach((view, groupId) => {
      view.measureInWindow((_left, top, _width, height) => {
        const layout = { top, bottom: top + height };
        groupLayoutsRef.current.set(groupId, layout);
        itemLayoutsRef.current.set(groupItemKey(groupId), layout);
      });
    });
  }

  function beginDrag(source: DragSource) {
    measureDragItems();
    clearSelection();
    setSelected(null);
    dragSourceRef.current = source;
    setDragSource(source);
    setDragTargetItemKey(null);
    setDragTargetEdge(null);
    setDragTargetGroupId(null);
    dragTargetRef.current = { itemKey: null, edge: null, groupId: null };
  }

  function startTaskDrag(taskId: string, _startY: number) {
    const containingGroup = listItems.find(
      (item): item is Extract<TaskListItem, { kind: 'group' }> => item.kind === 'group' && item.tasks.some(task => task.taskId === taskId),
    );
    beginDrag({
      kind: 'task',
      id: taskId,
      itemKey: taskItemKey(taskId),
      groupId: containingGroup?.group.groupId ?? null,
      taskIds: [taskId],
      height: Math.max(68, (taskLayoutsRef.current.get(taskId)?.bottom ?? 0) - (taskLayoutsRef.current.get(taskId)?.top ?? 0)),
    });
  }

  function startGroupDrag(groupId: string, _startY: number) {
    const group = groups.find(candidate => candidate.groupId === groupId);
    if (!group || isLinkedGroup(group)) return;
    beginDrag({
      kind: 'group',
      id: groupId,
      itemKey: groupItemKey(groupId),
      groupId,
      taskIds: group.taskIds,
      height: Math.max(64, (groupLayoutsRef.current.get(groupId)?.bottom ?? 0) - (groupLayoutsRef.current.get(groupId)?.top ?? 0)),
    });
  }

  function showTarget(target: DragTarget) {
    const current = dragTargetRef.current;
    if (current.itemKey === target.itemKey && current.edge === target.edge && current.groupId === target.groupId) return;
    dragTargetRef.current = target;
    setDragTargetItemKey(target.itemKey);
    setDragTargetEdge(target.edge);
    setDragTargetGroupId(target.groupId);
  }

  function updateDragTarget(id: string, moveY: number, _dy: number) {
    const source = dragSourceRef.current;
    if (!source || source.id !== id) return;

    if (source.kind === 'task') {
      const sourceTask = allTasks.find(task => task.taskId === source.id);
      const groupTarget = [...groupLayoutsRef.current.entries()].find(([groupId, layout]) => {
        if (groupId === source.groupId) return false;
        const group = groups.find(candidate => candidate.groupId === groupId);
        if (sourceTask?.mentalThreadId || (group && isLinkedGroup(group))) return false;
        const edgeZone = Math.min(40, (layout.bottom - layout.top) * 0.22);
        return moveY >= layout.top + edgeZone && moveY <= layout.bottom - edgeZone;
      });
      if (groupTarget) {
        showTarget({ itemKey: null, edge: null, groupId: groupTarget[0] });
        return;
      }
    }

    if (source.kind === 'task' && source.groupId) {
      const groupItem = listItems.find(
        (item): item is Extract<TaskListItem, { kind: 'group' }> => item.kind === 'group' && item.group.groupId === source.groupId,
      );
      const orderedKeys = groupItem?.tasks.map(task => taskItemKey(task.taskId)) ?? [];
      const childLayouts = new Map<DragItemKey, Pick<TaskDragLayout, 'top' | 'bottom'>>();
      orderedKeys.forEach(key => {
        const layout = taskLayoutsRef.current.get(key.slice('task:'.length));
        if (layout) childLayouts.set(key, layout);
      });
      const target = nearestTarget(moveY, [...childLayouts.entries()].filter(([key]) => key !== source.itemKey));
      if (!target) {
        showTarget({ itemKey: null, edge: null, groupId: null });
        return;
      }
      showTarget({ itemKey: target.itemKey, edge: target.edge, groupId: null });
      return;
    }

    const target = nearestTarget(moveY, [...itemLayoutsRef.current.entries()].filter(([key]) => key !== source.itemKey));
    if (!target) {
      showTarget({ itemKey: null, edge: null, groupId: null });
      return;
    }
    showTarget({ itemKey: target.itemKey, edge: target.edge, groupId: null });
  }

  async function finishDrag(id: string, _moveY: number) {
    const source = dragSourceRef.current;
    if (!source || source.id !== id) return;
    const target = dragTargetRef.current;
    if (target.groupId && source.kind === 'task') {
      const group = groups.find(candidate => candidate.groupId === target.groupId);
      resetDrag();
      const sourceTask = allTasks.find(task => task.taskId === source.id);
      if (group && !isLinkedGroup(group) && !sourceTask?.mentalThreadId && !group.taskIds.includes(source.id)) {
        try {
          animateLayout();
          await replaceGroupTasks(group.groupId, [...group.taskIds, source.id]);
        } catch (cause) {
          void showError('Could not add task to group', reportError('Could not add task to group', cause));
        }
      }
      return;
    }

    if (!target.itemKey || !target.edge || target.itemKey === source.itemKey) {
      resetDrag();
      return;
    }
    const targetItem = listItems.find(item => (item.kind === 'task'
      ? taskItemKey(item.task.taskId)
      : groupItemKey(item.group.groupId)) === target.itemKey);
    if (!targetItem) {
      resetDrag();
      return;
    }
    const targetTaskIds = targetItem.kind === 'task' ? [targetItem.task.taskId] : targetItem.group.taskIds;
    const rootTaskIds = allTasks.filter(task => !task.parentId).map(task => task.taskId);
    const reorderedTaskIds = moveTaskBlock(rootTaskIds, source.taskIds, targetTaskIds, target.edge);
    try {
      const reorderPromise = unstable_batchedUpdates(() => {
        resetDrag();
        return reorderTasks(reorderedTaskIds);
      });
      await reorderPromise;
    } catch (cause) {
      void showError('Could not reorder tasks', reportError('Could not reorder tasks', cause));
    }
  }

  async function addTaskToGroup(task: Task) {
    const group = groupTaskComposer;
    addTask(task);
    if (!group || isLinkedGroup(group) || task.mentalThreadId) return;
    try {
      await replaceGroupTasks(group.groupId, [...group.taskIds, task.taskId]);
    } catch (cause) {
      void showError('Could not add task to group', reportError('Could not add task to group', cause));
    } finally {
      setGroupTaskComposer(null);
    }
  }

  function registerGroupLayout(groupId: string) {
    groupRefs.current.get(groupId)?.measureInWindow((_x, top, _width, height) => {
      groupLayoutsRef.current.set(groupId, { top, bottom: top + height });
    });
  }

  function registerTaskLayout(taskId: string, layout: TaskDragLayout) {
    taskLayoutsRef.current.set(taskId, layout);
  }

  const registerTaskView = useCallback((taskId: string, view: View | null) => {
    if (view) taskRowRefs.current.set(taskId, view);
    else taskRowRefs.current.delete(taskId);
  }, []);

  async function changeCompletion(taskIds: string[], completed: boolean) {
    let previousOrder: string[] | null = null;
    // The saved order changes as the rows are released, so they move once.
    const reorder = () => {
      const { allTasks: tasks, groups: currentGroups, todayTasks: today } = latestRef.current;
      const unchangedSince = new Set(tasks.filter(task => task.completed === completed).map(task => task.taskId));
      const currentTaskOrder = tasks.filter(task => !task.parentId).map(task => task.taskId);
      const nextTaskOrder = reorderTaskIdsForCompletionChanges(
        currentTaskOrder,
        taskIds.filter(taskId => unchangedSince.has(taskId)).map(taskId => ({ taskId, completed })),
        tasks,
        currentGroups,
        new Set(today.filter(task => !task.parentId).map(task => task.taskId)),
      );
      if (nextTaskOrder.every((taskId, index) => taskId === currentTaskOrder[index])) return;
      previousOrder = currentTaskOrder;
      void reorderTasks(nextTaskOrder).catch(cause => {
        void showError('Could not reorder tasks', reportError('Could not reorder tasks', cause));
      });
    };
    try {
      await setTasksCompleted(taskIds, completed, reorder);
    } catch (cause) {
      // reorderTasks reloads the saved order itself when this fails too.
      if (previousOrder) void reorderTasks(previousOrder).catch(() => undefined);
      throw cause;
    }
  }

  async function performBulkCompletion(completed: boolean) {
    if (bulkActionLoading || selectedTasks.length === 0) return;
    const taskIds = selectedTasks.map(task => task.taskId);
    clearSelection();
    try {
      await changeCompletion(taskIds, completed);
    } catch (cause) {
      void showError('Could not update tasks', reportError('Could not update tasks', cause));
    }
  }

  async function moveSelectedToDate(scheduledPerformDateTime: string) {
    if (bulkActionLoading || selectedTasks.length === 0) return;
    setBulkDateSaving(true);
    try {
      await moveTasksToDate(selectedTaskActionIds, scheduledPerformDateTime);
      clearSelection();
    } catch (cause) {
      void showError('Could not move tasks', reportError('Could not move tasks', cause));
    } finally {
      setBulkDateSaving(false);
    }
  }

  async function confirmBulkDelete() {
    try {
      const { deleted, refreshNeeded } = await deleteTasks(selectedTasks, () => setBulkActionLoading(true));
      if (!deleted) return;
      selectedTasks.forEach(task => removeTask(task.taskId));
      clearSelection();
      if (refreshNeeded) await refreshTasks();
    } catch (cause) {
      void showError('Could not delete tasks', reportError('Could not delete tasks', cause));
    } finally {
      setBulkActionLoading(false);
    }
  }

  async function toggle(task: Task) {
    try {
      await changeCompletion([task.taskId], !task.completed);
    } catch (cause) {
      void showError('Could not update task', reportError('Could not update task', cause));
    }
  }

  const allTodayDone = allDayTasksComplete(todayTasks, localDate());
  const showCompletedToday = showCompletedTasks || !hideTodayCompletedTasks;
  const settlingToday = useMemo(() => settlingTaskIds(todayTasks, heldCompletions), [heldCompletions, todayTasks]);
  const layOutToday = (tasks: Task[]) => {
    const schedule = orderHomeSchedule(tasks);
    return buildTaskListItems(
      schedule.filter(task => !task.parentId && (showCompletedToday || !task.completed)),
      groups,
      schedule,
    );
  };
  const listItems = replaceStandIns(layOutToday(standInsForSettling(todayTasks, settlingToday)), settlingToday);
  const remainingRows = settlingToday.size > 0 ? rowKeys(layOutToday(todayTasks)) : null;
  const isLeaving = (rowKey: string) => remainingRows !== null && !remainingRows.has(rowKey);
  // Like the web, done tasks from earlier days are not leftovers.
  const leftoverTasks = useMemo(() => pastTasks
    .filter(task => !task.parentId && (!task.completed || heldCompletions.has(task.taskId))), [heldCompletions, pastTasks]);
  const loadMoreLeftovers = async () => {
    if (loadingMoreLeftovers) return;
    setLoadingMoreLeftovers(true);
    try {
      await loadMorePastTasks();
    } catch (cause) {
      void showError('Could not load older tasks', reportError('Could not load older tasks', cause));
    } finally {
      setLoadingMoreLeftovers(false);
    }
  };
  const groupableTodayTasks = todayTasks.filter(
    task => !task.parentId && !task.mentalThreadId && (showCompletedToday || !task.completed),
  );
  const selectionActive = selectedTaskIds.length > 0 || selectedGroupIds.length > 0;
  const draggedTaskId = dragSource?.kind === 'task' ? dragSource.id : null;
  const draggedGroupId = dragSource?.kind === 'group' ? dragSource.id : null;
  const dragPreviewOffsets = (() => {
    if (!dragSource || !dragTargetItemKey || !dragTargetEdge || dragTargetGroupId) return new Map<DragItemKey, number>();
    if (dragSource.kind === 'task' && dragSource.groupId) {
      const sourceGroup = listItems.find(
        (item): item is Extract<TaskListItem, { kind: 'group' }> => item.kind === 'group' && item.group.groupId === dragSource.groupId,
      );
      return previewOffsetsForDrag(
        sourceGroup?.tasks.map(task => taskItemKey(task.taskId)) ?? [],
        dragSource.itemKey,
        dragTargetItemKey,
        dragTargetEdge,
        dragSource.height,
      );
    }
    return previewOffsetsForDrag(
      listItems.map(item => item.kind === 'task' ? taskItemKey(item.task.taskId) : groupItemKey(item.group.groupId)),
      dragSource.itemKey,
      dragTargetItemKey,
      dragTargetEdge,
      dragSource.height + TASK_LIST_GAP,
    );
  })();
  const todayEvents = useMemo<TodayEventItem[]>(() => {
    const start = new Date(`${displayDayKey}T00:00:00`);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    const today = localDate(start);
    return (eventsResource.data ?? [])
      .filter(isNormalCalendarEvent)
      .flatMap(event => expandCalendarEvent(event, start, end)
        .filter(occurrence => datesCoveredByOccurrence(occurrence).includes(today))
        .map(occurrence => ({ event, occurrence })))
      .sort((first, second) => {
        if (first.occurrence.allDay !== second.occurrence.allDay) return first.occurrence.allDay ? -1 : 1;
        return (first.occurrence.start || '').localeCompare(second.occurrence.start || '')
          || first.event.title.localeCompare(second.event.title);
      });
  }, [displayDayKey, eventsResource.data]);
  const calendarsById = useMemo(
    () => new Map((calendarsResource.data ?? []).map(calendar => [calendar.id, calendar])),
    [calendarsResource.data],
  );

  function openTodayInCalendar() {
    // The calendar tab stays mounted, so tell it which day to show; `at` makes a repeat press count.
    router.push({ pathname: '/calendar', params: { date: displayDayKey, at: String(Date.now()) } });
  }

  async function refreshToday() {
    setPullRefreshing(true);
    try {
      await Promise.all([resource.reload(), eventsResource.reload(), calendarsResource.reload(), reloadSnapshot(), refreshTasks()]);
    } finally {
      setPullRefreshing(false);
    }
  }

  // Home appears in one go: every part it shows has either arrived or failed.
  const homeReady = homeDisplayPreferencesReady && tasksReady
    && Boolean(resource.data || resource.error)
    && (!showTodaySnapshot || snapshotResource.data !== null)
    && (!showTodayEvents || Boolean(
      (eventsResource.data || eventsResource.error) && (calendarsResource.data || calendarsResource.error),
    ));

  return (
    <GroupCollapseContext.Provider value={movingGroups}>
    <Screen
      contentStyle={{ paddingTop: 12 }}
      refreshing={pullRefreshing}
      refreshEnabled={dragSource === null}
      onRefresh={() => void refreshToday()}
      overlay={(
        <TaskSelectionActionsPopup
          visible={selectedTaskIds.length > 0 || selectedGroupIds.length > 0}
          taskCount={selectedTasks.length}
          loading={bulkActionLoading || bulkDateSaving}
          canGroup={canGroupSelectedTasks}
          canMoveToDate
          canDelete
          onComplete={() => void performBulkCompletion(true)}
          onMoveToDate={() => setBulkDateOpen(true)}
          onGroup={openCreateGroup}
          onDelete={() => void confirmBulkDelete()}
          onDismiss={clearSelection}
        />
      )}>
      {!homeReady && <HomeSkeleton snapshot={showTodaySnapshot} events={showTodayEvents} />}
      {homeReady && resource.error && !resource.data && <ErrorView message={resource.error} retry={() => void resource.reload()} />}
      {homeReady && resource.data && (
        <Reanimated.View entering={FadeIn.duration(220)} style={styles.page}>
          {showTodaySnapshot && <TodaySnapshotCard snapshot={snapshotResource.data} />}

          <View style={styles.spaceBetween}>
            <AppText variant="heading">Today’s tasks</AppText>
            <View style={styles.taskActions}>
              {groupableTodayTasks.length > 1 && (
                <AppButton
                  compact
                  label="Group"
                  icon="folder-open-outline"
                  variant="secondary"
                  onPress={openCreateGroup}
                />
              )}
              <AppButton compact label="Add" icon="add" onPress={() => setComposerOpen(true)} />
            </View>
          </View>
          <View style={styles.list}>
            {allTodayDone && <AllDoneBanner />}
            {listItems.length ? listItems.map(item => {
              const itemKey = item.kind === 'task' ? taskItemKey(item.task.taskId) : groupItemKey(item.group.groupId);
              const rowDragged = item.kind === 'task'
                ? draggedTaskId === item.task.taskId
                : draggedGroupId === item.group.groupId;
              return (
              <RowMotion key={itemKey} groupId={item.kind === 'group' ? item.group.groupId : undefined} leaving={isLeaving(itemKey)} style={rowDragged && styles.draggedRow}>
              {item.kind === 'task' ? (
              <TaskRow
                task={item.task}
                prefetchDetails
                onToggle={() => void toggle(item.task)}
                onPress={() => selectedTaskIds.length || selectedGroupIds.length ? toggleSelection(item.task.taskId) : setSelected(item.task)}
                onLongPress={() => startSelection(item.task.taskId)}
                onSelectionToggle={selectedTaskIds.length || selectedGroupIds.length ? () => toggleSelection(item.task.taskId) : undefined}
                selected={selectedTaskIdSet.has(item.task.taskId) || selectedGroupTaskIdSet.has(item.task.taskId)}
                dragEnabled={!selectionActive}
                dragging={draggedTaskId === item.task.taskId}
                dragInProgress={Boolean(dragSource)}
                dragPreviewOffset={dragPreviewOffsets.get(itemKey) ?? 0}
                dropTarget={dragTargetItemKey === taskItemKey(item.task.taskId)}
                dropTargetEdge={dragTargetItemKey === taskItemKey(item.task.taskId) ? dragTargetEdge ?? undefined : undefined}
                onDragLayout={registerTaskLayout}
                onDragViewRef={registerTaskView}
                onDragStart={startTaskDrag}
                onDragMove={updateDragTarget}
                onDragEnd={finishDrag}
                onDragCancel={resetDrag}
              />
              ) : (
              <DraggableTaskGroup
                groupId={item.group.groupId}
                enabled={!selectionActive && !item.group.isStatGroup}
                dragging={draggedGroupId === item.group.groupId}
                dragInProgress={Boolean(dragSource)}
                dragPreviewOffset={dragPreviewOffsets.get(itemKey) ?? 0}
                onViewRef={(_groupId, node) => {
                  if (node) groupRefs.current.set(item.group.groupId, node);
                  else groupRefs.current.delete(item.group.groupId);
                }}
                onLayout={() => registerGroupLayout(item.group.groupId)}
                onDragStart={startGroupDrag}
                onDragMove={updateDragTarget}
                onDragEnd={finishDrag}
                onDragCancel={resetDrag}
                style={[
                  styles.group,
                  {
                    borderWidth: selectedGroupIdSet.has(item.group.groupId) || dragTargetGroupId === item.group.groupId || draggedGroupId === item.group.groupId ? 2 : 0,
                    borderColor: selectedGroupIdSet.has(item.group.groupId) || dragTargetGroupId === item.group.groupId || draggedGroupId === item.group.groupId ? colors.accent : colors.border,
                    backgroundColor: draggedGroupId === item.group.groupId ? colors.surface : 'transparent',
                    overflow: dragSource ? 'visible' : 'hidden',
                  },
                ]}
                header={(
                  <SilentPressable
                    accessibilityRole="button"
                    accessibilityLabel={`${collapsedGroupIds.has(item.group.groupId) ? 'Expand' : 'Collapse'} ${item.group.name}`}
                    accessibilityState={{ expanded: !collapsedGroupIds.has(item.group.groupId) }}
                    onPress={event => { event.stopPropagation(); toggleGroup(item.group.groupId); }}
                    style={({ pressed }) => [
                      styles.groupHeader,
                      collapsedGroupIds.has(item.group.groupId) ? styles.groupHeaderCollapsed : styles.groupHeaderExpanded,
                      { backgroundColor: 'transparent' },
                      pressed && styles.pressed,
                    ]}
                  >
                    <GroupConnector visible={!collapsedGroupIds.has(item.group.groupId)} color={colors.border} style={styles.groupConnector} />
                    <GroupChevron
                      collapsed={collapsedGroupIds.has(item.group.groupId)}
                      color={selectedGroupIdSet.has(item.group.groupId) || dragTargetGroupId === item.group.groupId ? colors.accent : colors.textMuted}
                    />
                    <View style={styles.groupSelection}>
                      <AppText variant="label" style={[styles.groupTitle, (selectedGroupIdSet.has(item.group.groupId) || dragTargetGroupId === item.group.groupId) && { color: colors.accent }]}>{item.group.name}</AppText>
                      <AppText variant="caption" color="muted">{item.tasks.length}</AppText>
                    </View>
                    <SilentPressable
                      accessibilityRole="button"
                      accessibilityLabel={`Add task to ${item.group.name}`}
                      accessibilityState={{ disabled: isLinkedGroup(item.group) }}
                      hitSlop={8}
                      disabled={isLinkedGroup(item.group)}
                      onPress={event => { event.stopPropagation(); setGroupTaskComposer(item.group); }}
                      style={({ pressed }) => [styles.groupSelect, isLinkedGroup(item.group) && styles.disabledControl, pressed && styles.pressed]}>
                      <Ionicons name="add-circle-outline" size={22} color={isLinkedGroup(item.group) ? colors.border : selectedGroupIdSet.has(item.group.groupId) ? colors.accent : colors.textMuted} />
                    </SilentPressable>
                    {!item.group.isStatGroup && (
                      <SilentPressable
                        accessibilityRole="button"
                        accessibilityLabel={`Edit ${item.group.name}`}
                        hitSlop={8}
                        onPress={event => { event.stopPropagation(); openEditGroup(item.group); }}
                        style={({ pressed }) => [styles.groupSelect, pressed && styles.pressed]}>
                        <Ionicons name="create-outline" size={20} color={colors.textMuted} />
                      </SilentPressable>
                    )}
                    <SilentPressable
                      accessibilityRole="button"
                      accessibilityLabel={`${selectedGroupIdSet.has(item.group.groupId) ? 'Deselect' : 'Select'} ${item.group.name}`}
                      accessibilityState={{ selected: selectedGroupIdSet.has(item.group.groupId) }}
                      hitSlop={8}
                      onPress={event => { event.stopPropagation(); toggleGroupSelection(item.group.groupId); }}
                      style={({ pressed }) => [styles.groupSelect, pressed && styles.pressed]}>
                      <Ionicons
                        name={selectedGroupIdSet.has(item.group.groupId) ? 'checkmark-circle' : 'ellipse-outline'}
                        size={22}
                        color={selectedGroupIdSet.has(item.group.groupId) ? colors.accent : colors.textMuted}
                      />
                    </SilentPressable>
                  </SilentPressable>
                )}
              >
                <Collapsible groupId={item.group.groupId} expanded={!collapsedGroupIds.has(item.group.groupId)}>
                  <View
                    style={[
                      styles.groupTasks,
                      { borderLeftColor: colors.border },
                    ]}>
                    {item.tasks.map(task => (
                        <RowMotion
                        key={task.taskId}
                        leaving={isLeaving(groupTaskKey(item.group.groupId, task.taskId))}
                        style={draggedTaskId === task.taskId && styles.draggedRow}
                        >
                        <TaskRow
                        task={task}
                        prefetchDetails
                        onToggle={() => void toggle(task)}
                        onPress={() => selectedTaskIds.length || selectedGroupIds.length ? toggleSelection(task.taskId) : setSelected(task)}
                        onLongPress={() => startSelection(task.taskId)}
                        onSelectionToggle={selectedTaskIds.length || selectedGroupIds.length ? () => toggleSelection(task.taskId) : undefined}
                        selected={selectedTaskIdSet.has(task.taskId) || selectedGroupTaskIdSet.has(task.taskId)}
                        dragEnabled={!selectionActive && !item.group.isStatGroup}
                        dragging={draggedTaskId === task.taskId}
                        dragInProgress={Boolean(dragSource)}
                        dragPreviewOffset={dragPreviewOffsets.get(taskItemKey(task.taskId)) ?? 0}
                        dropTarget={dragTargetItemKey === taskItemKey(task.taskId)}
                        dropTargetEdge={dragTargetItemKey === taskItemKey(task.taskId) ? dragTargetEdge ?? undefined : undefined}
                        onDragLayout={registerTaskLayout}
                        onDragViewRef={registerTaskView}
                        onDragStart={startTaskDrag}
                        onDragMove={updateDragTarget}
                        onDragEnd={finishDrag}
                        onDragCancel={resetDrag}
                        inGroup
                        groupLast={task.taskId === item.tasks[item.tasks.length - 1]?.taskId}
                        showSelectionBorder={!selectedGroupIdSet.has(item.group.groupId)}
                        />
                        </RowMotion>
                    ))}
                  </View>
                </Collapsible>
                {dragTargetItemKey === groupItemKey(item.group.groupId) && (
                  <View
                    pointerEvents="none"
                    style={[
                      styles.groupDropIndicator,
                      dragTargetEdge === 'after' ? styles.groupDropIndicatorAfter : styles.groupDropIndicatorBefore,
                      { backgroundColor: colors.accent, shadowColor: colors.accent },
                    ]}
                  />
                )}
              </DraggableTaskGroup>
              )}
              </RowMotion>
              );
            }) : allTodayDone ? null : (
              <Card style={styles.emptyCard}>
                <AppText variant="heading">Nothing scheduled</AppText>
                <AppText color="muted">Leave the space open, or add one small next action.</AppText>
              </Card>
            )}
          </View>
          {leftoverTasks.length > 0 && (
            <RowMotion>
            <TaskSection
              title="Leftovers"
              count={leftoverTasks.length}
              completedCount={leftoverTasks.filter(task => task.completed).length}
              expanded={leftoversExpanded}
              onToggle={() => setLeftoversExpanded(expanded => !expanded)}
              emptyMessage="No older tasks"
              showMore={hasMorePastTasks ? {
                label: `Show next ${TASK_PAGE_BATCH_SIZE} older tasks`,
                loading: loadingMoreLeftovers,
                onPress: () => void loadMoreLeftovers(),
              } : undefined}
            >
              <View style={styles.list}>
                {leftoverTasks.map(task => (
                  <RowMotion key={task.taskId} leaving={task.completed}>
                  <TaskRow
                    task={task}
                    prefetchDetails
                    onToggle={() => void toggle(task)}
                    onPress={() => selectedTaskIds.length || selectedGroupIds.length ? toggleSelection(task.taskId) : setSelected(task)}
                    onLongPress={() => startSelection(task.taskId)}
                    onSelectionToggle={selectedTaskIds.length || selectedGroupIds.length ? () => toggleSelection(task.taskId) : undefined}
                    selected={selectedTaskIdSet.has(task.taskId)}
                  />
                  </RowMotion>
                ))}
              </View>
            </TaskSection>
            </RowMotion>
          )}
          {showTodayEvents && (
            <RowMotion>
            <Card style={[styles.flatCard, styles.eventsCard]}>
              <View style={styles.spaceBetween}>
                <AppText variant="heading">Today’s events</AppText>
                <AppButton compact variant="ghost" label="Calendar" icon="calendar-outline" onPress={openTodayInCalendar} />
              </View>
              {eventsResource.loading && !eventsResource.data ? (
                <AppText color="muted">Loading events…</AppText>
              ) : eventsResource.error && !eventsResource.data ? (
                <AppText color="danger">Events are unavailable right now.</AppText>
              ) : todayEvents.length === 0 ? (
                <AppText color="muted">No events scheduled for today.</AppText>
              ) : (
                <View style={styles.eventsList}>
                  {todayEvents.map(({ event, occurrence }) => (
                    <SilentPressable
                      key={`${event.id}-${occurrence.occurrenceKey}`}
                      accessibilityRole="button"
                      accessibilityLabel={`${event.title}, ${occurrence.allDay ? 'all day' : formatCalendarTime(occurrence.start, event.timeZone)}`}
                      onPress={openTodayInCalendar}
                      style={({ pressed }) => [styles.eventRow, pressed && styles.pressed]}>
                      <View style={[styles.eventDot, { backgroundColor: calendarColorHex(calendarsById.get(event.calendarId)?.color, colors.accent) }]} />
                      <View style={styles.eventCopy}>
                        <AppText variant="label" numberOfLines={2} style={occurrence.status === 'CANCELLED' && styles.cancelled}>{event.title}</AppText>
                        <AppText variant="caption" color="muted">
                          {occurrence.allDay ? 'All day' : formatCalendarTime(occurrence.start, event.timeZone)}
                          {occurrence.status === 'CANCELLED' ? ' · Cancelled' : ''}
                        </AppText>
                      </View>
                      <Ionicons name="chevron-forward" size={17} color={colors.textMuted} />
                    </SilentPressable>
                  ))}
                </View>
              )}
            </Card>
            </RowMotion>
          )}

        </Reanimated.View>
      )}
      <TaskComposerSheet
        visible={composerOpen}
        onClose={() => setComposerOpen(false)}
        onCreated={addTask}
        defaultSchedule="today"
      />
      <TaskComposerSheet
        key={`group-task-${groupTaskComposer?.groupId ?? 'closed'}`}
        visible={Boolean(groupTaskComposer)}
        onClose={() => setGroupTaskComposer(null)}
        onCreated={task => addTaskToGroup(task)}
        defaultSchedule="today"
      />
      <TaskGroupComposerSheet
        key={`${editingGroup?.groupId ?? 'new'}-${groupComposerOpen ? 'open' : 'closed'}`}
        visible={groupComposerOpen}
        taskIds={editingGroup?.taskIds ?? selectedTaskActionIds}
        group={editingGroup}
        availableTasks={editingGroup ? allTasks.filter(task => !task.parentId) : groupableTodayTasks}
        onClose={closeGroupComposer}
        onCreated={() => { clearSelection(); closeGroupComposer(); }}
      />
      <TaskBulkDateSheet
        key={`${bulkDateOpen}-${selectedTasks[0]?.scheduledPerformDateTime ?? ''}`}
        visible={bulkDateOpen}
        taskCount={selectedTasks.length}
        initialValue={selectedTasks[0]?.scheduledPerformDateTime ?? null}
        saving={bulkDateSaving}
        onClose={() => setBulkDateOpen(false)}
        onApply={value => void moveSelectedToDate(value)}
      />
      {bulkDeletePopup}
      <TaskDetailSheet
        key={selected?.taskId ?? 'no-task'}
        task={selected}
        onClose={() => setSelected(null)}
        onUpdated={updateTask}
        onSubtaskCreated={addTask}
        onDeleted={removeTask}
        onDeletedOccurrence={async id => {
          await api.tasks.removeOccurrence(id);
          removeTask(id);
        }}
        onDeletedFutureOccurrences={async id => {
          await api.tasks.removeFutureOccurrences(id);
          await refreshTasks();
        }}
      />
    </Screen>
    </GroupCollapseContext.Provider>
  );
}

// The group's guide line runs down from the middle of its chevron.
const GROUP_LINE_LEFT = TASK_ROW_INSET + 8;

const styles = StyleSheet.create({
  // Like task rows: no border or fill, sitting straight on the page.
  flatCard: { backgroundColor: 'transparent', borderWidth: 0, borderRadius: 0, shadowOpacity: 0, elevation: 0, paddingHorizontal: 0 },
  snapshotCard: { gap: 10, paddingVertical: 4 },
  snapshotEyebrow: { fontSize: 11, lineHeight: 15, letterSpacing: 1.1 },
  snapshotStateRow: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 11, paddingLeft: TASK_ROW_INSET - 4, paddingRight: 13 },
  snapshotStateText: { flex: 1, minWidth: 0, fontSize: 23, lineHeight: 29, letterSpacing: -0.35 },
  snapshotGoalPill: { flexShrink: 0, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 14 },
  eventsCard: { gap: 12, paddingVertical: 0 },
  eventsList: { gap: 4 },
  eventRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, paddingLeft: TASK_ROW_INSET + 5, paddingRight: 13 },
  eventDot: { width: 8, height: 8, borderRadius: 4 },
  eventCopy: { flex: 1, gap: 2 },
  cancelled: { textDecorationLine: 'line-through', opacity: 0.62 },
  spaceBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 14 },
  taskActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  // The gap Screen puts between its children.
  page: { gap: 16 },
  list: { gap: TASK_LIST_GAP },
  // Siblings are stacked by their wrappers, so the dragged row's own zIndex is not enough.
  draggedRow: { zIndex: 20 },
  group: { borderWidth: 0, borderRadius: 0, overflow: 'visible' },
  groupHeader: { minHeight: 64, borderTopLeftRadius: 19, borderTopRightRadius: 19, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: TASK_ROW_INSET, paddingRight: 14 },
  groupHeaderCollapsed: { borderBottomLeftRadius: 19, borderBottomRightRadius: 19 },
  groupHeaderExpanded: { borderBottomWidth: 0 },
  groupSelection: { flex: 1, minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 8 },
  groupTitle: { flex: 1 },
  groupSelect: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  groupTasks: { paddingVertical: 0, marginLeft: GROUP_LINE_LEFT, paddingLeft: 12, borderLeftWidth: 2 },
  groupConnector: { position: 'absolute', left: GROUP_LINE_LEFT, top: 42, bottom: 0, width: 2 },
  groupDropIndicator: { position: 'absolute', left: 12, right: 12, height: 3, borderRadius: 2, zIndex: 22, elevation: 4, shadowOpacity: 0.5, shadowRadius: 4 },
  groupDropIndicatorBefore: { top: -6.5 },
  groupDropIndicatorAfter: { bottom: -6.5 },
  pressed: { opacity: 0.7 },
  disabledControl: { opacity: 0.48 },
  emptyCard: { alignItems: 'center', gap: 6 },
});
