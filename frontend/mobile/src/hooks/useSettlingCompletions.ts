import { useCallback, useEffect, useRef, useState } from 'react';

import { COMPLETION_SETTLE_MS, type HeldCompletions } from '../../../shared/settlingCompletions';
import { ROW_MOVE_DURATION_MS } from '@/components/tasks/RowMotion';

/** Nothing is drawn when a task is reopened, so its row leaves sooner; rows still need a render to get ready. */
const REOPEN_SETTLE_MS = 80;

/** Holds tasks whose completion just changed in place, then releases their rows to move (see RowMotion). */
export function useSettlingCompletions() {
  const [heldCompletions, setHeldCompletions] = useState<HeldCompletions>(() => new Map());
  const [rowsMoving, setRowsMoving] = useState(false);
  const timersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const stopMovingRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach(timer => clearTimeout(timer));
      clearTimeout(stopMovingRef.current);
    };
  }, []);

  const holdCompletions = useCallback((taskIds: string[], completed: boolean, onRelease?: () => void) => {
    const timers = timersRef.current;
    clearTimeout(stopMovingRef.current);
    setRowsMoving(true);
    setHeldCompletions(previous => {
      const next = new Map(previous);
      // A task toggled again while held is still laid out as it was before the first tap.
      taskIds.forEach(taskId => { if (!next.has(taskId)) next.set(taskId, !completed); });
      return next;
    });
    const timer = setTimeout(() => {
      // A task toggled again meanwhile belongs to the later timer.
      const released = new Set(taskIds.filter(taskId => timers.get(taskId) === timer));
      released.forEach(taskId => timers.delete(taskId));
      setHeldCompletions(previous => new Map([...previous].filter(([taskId]) => !released.has(taskId))));
      if (timers.size === 0) {
        stopMovingRef.current = setTimeout(() => setRowsMoving(false), ROW_MOVE_DURATION_MS);
      }
      onRelease?.();
    }, completed ? COMPLETION_SETTLE_MS : REOPEN_SETTLE_MS);
    taskIds.forEach(taskId => timers.set(taskId, timer));
  }, []);

  return { heldCompletions, rowsMoving, holdCompletions };
}
