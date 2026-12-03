import { useCallback, useEffect, useRef, useState } from 'react';

import { COMPLETION_SETTLE_MS } from '../../../shared/settlingCompletions';
import { animateLayout } from '@/lib/motion';

/** Holds just-completed tasks in place while their animation plays, then lets the rows move or leave smoothly. */
export function useSettlingCompletions() {
  const [heldTaskIds, setHeldTaskIds] = useState<ReadonlySet<string>>(() => new Set());
  const timersRef = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const timers = timersRef.current;
    return () => timers.forEach(timer => clearTimeout(timer));
  }, []);

  const holdCompleted = useCallback((taskIds: string[]) => {
    const timers = timersRef.current;
    setHeldTaskIds(previous => new Set([...previous, ...taskIds]));
    taskIds.forEach(taskId => clearTimeout(timers.get(taskId)));
    const timer = setTimeout(() => {
      const released = new Set(taskIds.filter(taskId => timers.get(taskId) === timer));
      released.forEach(taskId => timers.delete(taskId));
      animateLayout(280);
      setHeldTaskIds(previous => new Set([...previous].filter(taskId => !released.has(taskId))));
    }, COMPLETION_SETTLE_MS);
    taskIds.forEach(taskId => timers.set(taskId, timer));
  }, []);

  return { heldTaskIds, holdCompleted };
}
