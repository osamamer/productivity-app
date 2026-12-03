import { useCallback, useEffect, useRef, useState } from 'react';
import { COMPLETION_SETTLE_MS, type HeldCompletions } from '../../../shared/settlingCompletions';

/** Holds just-completed tasks in place while their animation plays; `beforeRelease` runs right before rows move. */
export function useSettlingCompletions(beforeRelease?: () => void) {
    const [heldCompletions, setHeldCompletions] = useState<HeldCompletions>(() => new Map());
    const timersRef = useRef(new Map<string, number>());
    const beforeReleaseRef = useRef(beforeRelease);
    useEffect(() => { beforeReleaseRef.current = beforeRelease; }, [beforeRelease]);

    useEffect(() => {
        const timers = timersRef.current;
        return () => timers.forEach(timer => window.clearTimeout(timer));
    }, []);

    const holdCompleted = useCallback((taskIds: string[]) => {
        if (taskIds.length === 0) return;
        setHeldCompletions(previous => new Map([...previous, ...taskIds.map(taskId => [taskId, false] as const)]));
        taskIds.forEach(taskId => {
            window.clearTimeout(timersRef.current.get(taskId));
            timersRef.current.set(taskId, window.setTimeout(() => {
                timersRef.current.delete(taskId);
                beforeReleaseRef.current?.();
                setHeldCompletions(previous => new Map([...previous].filter(([id]) => id !== taskId)));
            }, COMPLETION_SETTLE_MS));
        });
    }, []);

    return { heldCompletions, holdCompleted };
}
