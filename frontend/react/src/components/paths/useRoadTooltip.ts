import { useCallback, useState, type PointerEvent } from 'react';

export interface RoadTip {
    text: string;
    x: number;
    y: number;
}

/** Follows the pointer over a road and reads the `data-tip` of whatever it is over (a week, a step, a pace marker). */
export function useRoadTooltip() {
    const [tip, setTip] = useState<RoadTip | null>(null);
    const show = useCallback((event: PointerEvent) => {
        const marked = (event.target as Element).closest?.('[data-tip]');
        const text = marked?.getAttribute('data-tip');
        setTip(text ? { text, x: event.clientX, y: event.clientY } : null);
    }, []);
    const hide = useCallback(() => setTip(null), []);
    return { tip, show, hide };
}
