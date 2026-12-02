import { useMemo, type PointerEvent } from 'react';

export interface RoadTip {
    text: string;
    x: number;
    y: number;
}

export interface RoadTooltipControl {
    show: (event: PointerEvent) => void;
    hide: () => void;
    subscribe: (listener: () => void) => () => void;
    current: () => RoadTip | null;
}

/**
 * Follows the pointer over a road and reads the `data-tip` of whatever it is over (a week, a step,
 * a pace marker). The tip lives outside React state so that pointer moves re-render only
 * `RoadTooltip`, never the roads, which are large SVGs.
 */
export function useRoadTooltip(): RoadTooltipControl {
    return useMemo(() => {
        let tip: RoadTip | null = null;
        const listeners = new Set<() => void>();
        const set = (next: RoadTip | null) => {
            if (tip === next) return;
            tip = next;
            listeners.forEach(listener => listener());
        };
        return {
            show: event => {
                const text = (event.target as Element).closest?.('[data-tip]')?.getAttribute('data-tip');
                set(text ? { text, x: event.clientX, y: event.clientY } : null);
            },
            hide: () => set(null),
            subscribe: listener => {
                listeners.add(listener);
                return () => { listeners.delete(listener); };
            },
            current: () => tip,
        };
    }, []);
}
