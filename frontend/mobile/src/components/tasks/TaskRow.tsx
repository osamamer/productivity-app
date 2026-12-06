import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { Animated as NativeAnimated, StyleSheet, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Reanimated from 'react-native-reanimated';

import { formatShortDate, formatTime, formatWeekday, localDate } from '@/lib/date';
import { taskWindow, windowDaysLeft } from '../../../../shared/taskWindow.ts';
import { taskPriorityColor } from '@/lib/taskPriority';
import { useAppTheme } from '@/providers/ThemeProvider';
import { api } from '@/services/api';
import type { Task } from '@/types/models';
import { AppText } from '../ui/AppText';
import { SilentPressable } from '../ui/SilentPressable';
import { StrikeThroughText } from './StrikeThroughText';
import { TaskCheckbox } from './TaskCheckbox';
import { DRAG_HOLD_DURATION_MS, useLongPressDrag } from './useLongPressDrag';

/** Left inset of a task row; group headers use it so their chevron sits over task checkboxes. */
export const TASK_ROW_INSET = 7;

export interface TaskDragLayout {
  left: number;
  top: number;
  width: number;
  bottom: number;
}

/** "Dec 7 · 10:00", or for a ranged task "any day until Thu" (or "last day"). */
function taskWhenCaption(task: Task, todayKey = localDate(new Date())): string {
  const window = taskWindow(task);
  if (window) {
    const left = windowDaysLeft(task, todayKey);
    if (left === 1) return 'Any day · last day';
    if (window.start > todayKey) return `Any day ${formatShortDate(window.start)} – ${formatShortDate(window.end)}`;
    return `Any day until ${left <= 7 ? formatWeekday(window.end) : formatShortDate(window.end)}`;
  }
  const time = formatTime(task.scheduledPerformDateTime);
  return `${formatShortDate(task.scheduledPerformDateTime)}${time ? ` · ${time}` : ''}`;
}

function TaskRowBody({ task, onToggle, onPress, onLongPress, onSelectionToggle, selected, onDelete, interactive = true }: {
  task: Task;
  onToggle: () => void;
  onPress?: () => void;
  onLongPress?: () => void;
  onSelectionToggle?: () => void;
  selected: boolean;
  onDelete?: () => void;
  interactive?: boolean;
}) {
  const { colors } = useAppTheme();
  const content = (
    <>
      <SilentPressable
        hitSlop={10}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: task.completed }}
        onPress={event => { event.stopPropagation(); onToggle(); }}>
        <TaskCheckbox checked={task.completed} color={taskPriorityColor(task.importance)} />
      </SilentPressable>
      <View style={styles.copy}>
        <StrikeThroughText variant="label" completed={task.completed}>{task.name}</StrikeThroughText>
        <AppText variant="caption" color="muted">{taskWhenCaption(task)}</AppText>
      </View>
      {selected && <Ionicons name="checkmark-circle" size={22} color={colors.accent} />}
      {onDelete && (
        <SilentPressable hitSlop={10} onPress={event => { event.stopPropagation(); onDelete(); }}>
          <Ionicons name="trash-outline" size={19} color={colors.textMuted} />
        </SilentPressable>
      )}
    </>
  );

  if (!interactive) return <View style={styles.row}>{content}</View>;
  return (
    <SilentPressable
      onPress={event => { event.stopPropagation(); (onSelectionToggle ?? onPress)?.(); }}
      onLongPress={event => { event.stopPropagation(); onLongPress?.(); }}
      delayLongPress={DRAG_HOLD_DURATION_MS}
      accessibilityState={selected ? { selected: true } : undefined}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.75 }]}>
      {content}
    </SilentPressable>
  );
}

export function TaskRow({ task, onToggle, onPress, onLongPress, onSelectionToggle, selected = false, onDelete, dragEnabled = false, dragging = false, dragInProgress = false, dragPreviewOffset = 0, dropTarget = false, dropTargetEdge, onDragLayout, onDragViewRef, onDragStart, onDragMove, onDragEnd, onDragCancel, inGroup = false, groupLast = false, showSelectionBorder = true, prefetchDetails = false }: {
  task: Task;
  onToggle: () => void;
  onPress?: () => void;
  onLongPress?: () => void;
  onSelectionToggle?: () => void;
  selected?: boolean;
  onDelete?: () => void;
  dragEnabled?: boolean;
  dragging?: boolean;
  dragInProgress?: boolean;
  dragPreviewOffset?: number;
  dropTarget?: boolean;
  dropTargetEdge?: 'before' | 'after';
  onDragLayout?: (taskId: string, layout: TaskDragLayout) => void;
  onDragViewRef?: (taskId: string, view: View | null) => void;
  onDragStart?: (taskId: string, startY: number) => void;
  onDragMove?: (taskId: string, moveY: number, dy: number) => void;
  onDragEnd?: (taskId: string, moveY: number) => void;
  onDragCancel?: (taskId: string) => void;
  inGroup?: boolean;
  groupLast?: boolean;
  showSelectionBorder?: boolean;
  prefetchDetails?: boolean;
}) {
  const { colors } = useAppTheme();
  const rowRef = useRef<View>(null);
  const [animatedPreviewOffset] = useState(() => new NativeAnimated.Value(0));
  const drag = useLongPressDrag({
    id: task.taskId,
    enabled: dragEnabled,
    onStart: onDragStart,
    onMove: onDragMove,
    onEnd: onDragEnd,
    onCancel: onDragCancel,
    onHold: onLongPress ? () => onLongPress() : undefined,
  });
  useEffect(() => {
    if (!prefetchDetails) return;
    void api.tasks.details(task).catch(cause => {
      console.error('Could not prefetch mobile task details:', cause);
    });
  }, [prefetchDetails, task]);
  useEffect(() => {
    animatedPreviewOffset.stopAnimation();
    if (!dragInProgress) {
      animatedPreviewOffset.setValue(0);
      return;
    }
    NativeAnimated.spring(animatedPreviewOffset, {
      toValue: dragPreviewOffset,
      stiffness: 520,
      damping: 48,
      mass: 0.7,
      overshootClamping: true,
      useNativeDriver: true,
    }).start();
  }, [animatedPreviewOffset, dragInProgress, dragPreviewOffset]);
  function measureRow() {
    if (!onDragLayout) return;
    rowRef.current?.measureInWindow((left, top, width, height) => onDragLayout(task.taskId, { left, top, width, bottom: top + height }));
  }
  const showDrag = dragging || drag.dragging;
  return (
    <GestureDetector gesture={drag.gesture}>
      <View
        collapsable={false}
        ref={view => {
          rowRef.current = view;
          onDragViewRef?.(task.taskId, view);
        }}
        onLayout={measureRow}
        style={showDrag && styles.dragHost}>
        <NativeAnimated.View style={{ transform: [{ translateY: animatedPreviewOffset }] }}>
          <Reanimated.View
            style={[styles.container, inGroup && styles.groupedContainer, groupLast && styles.groupedLast, {
              backgroundColor: showDrag ? colors.surface : 'transparent',
              borderColor: showDrag ? colors.accent : 'transparent',
            }, selected && showSelectionBorder && (inGroup ? { borderLeftWidth: 3, borderLeftColor: colors.accent } : { borderColor: colors.accent, borderWidth: 2 }),
            drag.animatedStyle,
            showDrag && styles.dragging,
            ]}>
          <TaskRowBody
            task={task}
            onToggle={onToggle}
            onPress={onPress}
            onLongPress={dragEnabled ? undefined : onLongPress}
            onSelectionToggle={onSelectionToggle}
            selected={selected}
            onDelete={onDelete}
            interactive={!showDrag}
          />
          {dropTarget && (
            <View
              pointerEvents="none"
              style={[
                styles.dropIndicator,
                { backgroundColor: colors.accent, shadowColor: colors.accent },
                dropTargetEdge === 'after'
                  ? [styles.dropIndicatorAfter, !inGroup && styles.dropIndicatorAfterGap]
                  : [styles.dropIndicatorBefore, !inGroup && styles.dropIndicatorBeforeGap],
              ]}
            />
          )}
          </Reanimated.View>
        </NativeAnimated.View>
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  container: { borderRadius: 12, borderWidth: 0, overflow: 'visible', position: 'relative' },
  groupedContainer: { borderRadius: 0, borderWidth: 0 },
  groupedLast: { borderBottomWidth: 0 },
  dragHost: { zIndex: 20 },
  dragging: { zIndex: 20, borderRadius: 18, borderWidth: 1, shadowColor: '#11111A', shadowOffset: { width: 0, height: 7 }, shadowRadius: 12, shadowOpacity: 0.24 },
  dropIndicator: { position: 'absolute', left: 12, right: 12, height: 3, borderRadius: 2, zIndex: 22, elevation: 4, shadowOpacity: 0.5, shadowRadius: 4 },
  dropIndicatorBefore: { top: -1.5 },
  dropIndicatorAfter: { bottom: -1.5 },
  dropIndicatorBeforeGap: { top: -6.5 },
  dropIndicatorAfterGap: { bottom: -6.5 },
  row: {
    minHeight: 68,
    borderRadius: 0,
    paddingVertical: 12,
    paddingLeft: TASK_ROW_INSET,
    paddingRight: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  copy: { flex: 1, gap: 4 },
});
