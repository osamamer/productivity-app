import { RefObject, useCallback, useEffect, useRef } from 'react';
import type FullCalendar from '@fullcalendar/react';

/**
 * FullCalendar stacks multi-day bars at heights it measures once, so an event that grows later
 * (a web font finishing loading, wrapped text) leaves the bars overlapping each other and the
 * events below. Watching each mounted event and re-measuring once a frame keeps them apart.
 */
export function useEventSizeRemeasure(calendarRef: RefObject<FullCalendar | null>) {
    const observerRef = useRef<ResizeObserver | null>(null);
    const frameRef = useRef<number | null>(null);

    const observer = useCallback(() => {
        if (observerRef.current || typeof ResizeObserver === 'undefined') return observerRef.current;
        observerRef.current = new ResizeObserver(() => {
            if (frameRef.current !== null) return;
            frameRef.current = requestAnimationFrame(() => {
                frameRef.current = null;
                calendarRef.current?.getApi().updateSize();
            });
        });
        return observerRef.current;
    }, [calendarRef]);

    useEffect(() => () => {
        observerRef.current?.disconnect();
        if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    }, []);

    const watch = useCallback((element: HTMLElement) => observer()?.observe(element), [observer]);
    const unwatch = useCallback((element: HTMLElement) => observerRef.current?.unobserve(element), []);
    return { watch, unwatch };
}
