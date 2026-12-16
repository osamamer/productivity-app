import { RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { readTaskPagePlace, saveTaskPagePlace } from '../services/utils/taskPagePlace';

/** Applies `target` to the box, again as its content grows (subtasks arrive late), until the user scrolls it. */
function restorePanelScroll(panel: HTMLElement, target: number): () => void {
    let settled = false;
    const apply = () => { if (!settled) panel.scrollTop = target; };
    const settle = () => { settled = true; };
    apply();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(apply);
    if (panel.firstElementChild) observer?.observe(panel.firstElementChild);
    const timer = window.setTimeout(settle, 1500);
    panel.addEventListener('wheel', settle, { passive: true });
    panel.addEventListener('pointerdown', settle, { passive: true });
    panel.addEventListener('keydown', settle);
    return () => {
        window.clearTimeout(timer);
        observer?.disconnect();
        panel.removeEventListener('wheel', settle);
        panel.removeEventListener('pointerdown', settle);
        panel.removeEventListener('keydown', settle);
    };
}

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
export function useTaskPagePlace({ root, panel, ready, taskId, restoreTask }: {
    root: RefObject<HTMLElement>;
    /** The scrollable box showing the highlighted task. */
    panel?: RefObject<HTMLElement>;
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

    const panelTarget = useRef<number | null>(null);
    useLayoutEffect(() => {
        if (restored && panelTarget.current === null) {
            const place = readTaskPagePlace();
            panelTarget.current = place.panelTaskId && place.panelTaskId === taskId ? place.panelScrollTop ?? 0 : 0;
        }
    }, [restored, taskId]);

    useLayoutEffect(() => {
        const box = restored ? panel?.current : null;
        if (!box || !taskId) return undefined;
        const target = panelTarget.current;
        panelTarget.current = 0;
        let stop: (() => void) | undefined;
        if (target) stop = restorePanelScroll(box, target);
        else box.scrollTop = 0;
        const remember = () => saveTaskPagePlace({ panelScrollTop: box.scrollTop, panelTaskId: taskId });
        box.addEventListener('scroll', remember, { passive: true });
        return () => {
            stop?.();
            box.removeEventListener('scroll', remember);
        };
    }, [restored, panel, taskId]);
}
