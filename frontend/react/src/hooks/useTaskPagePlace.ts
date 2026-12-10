import { RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { readTaskPagePlace, saveTaskPagePlace } from '../services/utils/taskPagePlace';

function scrollParent(element: HTMLElement | null): HTMLElement | null {
    for (let node = element?.parentElement ?? null; node; node = node.parentElement) {
        if (/auto|scroll/.test(window.getComputedStyle(node).overflowY)) return node;
    }
    return null;
}

/**
 * Remembers the highlighted task and how far the page was scrolled, and brings them back once `ready`
 * says the list is there. `restoreTask` highlights the remembered task.
 */
export function useTaskPagePlace({ root, ready, taskId, restoreTask }: {
    root: RefObject<HTMLElement>;
    ready: boolean;
    taskId: string | null;
    restoreTask: (taskId: string) => void;
}): void {
    const [restored, setRestored] = useState(false);

    useLayoutEffect(() => {
        if (!ready || restored) return;
        const place = readTaskPagePlace();
        if (place.taskId) restoreTask(place.taskId);
        const scroller = scrollParent(root.current);
        if (scroller) scroller.scrollTop = place.scrollTop;
        setRestored(true);
    }, [ready, restoreTask, restored, root]);

    // A remembered task that is not on screen must not be forgotten just by visiting.
    const highlighted = useRef(false);
    useEffect(() => {
        if (!restored || (!taskId && !highlighted.current)) return;
        highlighted.current = true;
        saveTaskPagePlace({ taskId });
    }, [restored, taskId]);

    useLayoutEffect(() => {
        const scroller = restored ? scrollParent(root.current) : null;
        if (!scroller) return undefined;
        const remember = () => saveTaskPagePlace({ scrollTop: scroller.scrollTop });
        scroller.addEventListener('scroll', remember, { passive: true });
        return () => scroller.removeEventListener('scroll', remember);
    }, [restored, root]);
}
