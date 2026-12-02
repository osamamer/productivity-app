import { getStatFeedback } from '../../services/statFeedback';
import type { StatDefinition, StatEntryStatus } from '../../types/Stats';

/** The pulse after saving uses the same gold, so the ring it draws is the border that stays. */
export const GOLD_FEEDBACK_COLOR = '#E8A300';
export const GOLD_MARK_COLOR = '#5E3E00';

/**
 * A yes on a good yes/no stat with a repeating task earns a gold circle when nothing was scheduled for it that day:
 * a yes the user got to without a plan. Without a repeating task there is no plan to beat, so no gold. A no on a bad stat stays green, since not doing something bad is not something planned.
 */
export function isGoldStatAnswer(
    definition: StatDefinition,
    value: number | undefined,
    status: StatEntryStatus = 'RECORDED',
    scheduled = false,
): boolean {
    return definition.type === 'BOOLEAN'
        && Boolean(definition.recurringTaskSeriesId)
        && value === 1
        && status !== 'NOT_PLANNED'
        && !scheduled
        && getStatFeedback(definition, value) === 'CELEBRATE';
}

/** Whether gold is possible for the stat at all, so scheduled days are only looked up when they matter. */
export function canEarnGold(definition: StatDefinition): boolean {
    return isGoldStatAnswer(definition, 1);
}

export const goldStatCircleSx = {
    position: 'relative',
    overflow: 'hidden',
    boxSizing: 'border-box',
    // A thick metallic frame (border-box layer) around a brighter face (padding-box layer), like a medal.
    border: '1.5px solid transparent',
    background: [
        'radial-gradient(circle at 35% 30%, #FFF4C2 0%, #FFD24D 40%, #F5AE0A 100%) padding-box',
        'conic-gradient(from 210deg, #FFF8D6, #D18F00, #FFE07A, #A86F00, #FFF1B0, #D18F00, #FFF8D6) border-box',
    ].join(', '),
    boxShadow: 'inset 0 0 0 1px rgba(110, 72, 0, 0.5), 0 1px 3px rgba(0, 0, 0, 0.45), 0 0 6px rgba(255, 186, 30, 0.45)',
    '&::after': {
        content: '""',
        position: 'absolute',
        inset: 0,
        background: 'linear-gradient(115deg, transparent 30%, rgba(255, 255, 255, 0.85) 48%, transparent 64%)',
        transform: 'translateX(-120%)',
        animation: 'stat-gold-gleam 3.6s ease-in-out infinite',
        pointerEvents: 'none',
    },
    '@keyframes stat-gold-gleam': {
        '0%, 55%': { transform: 'translateX(-120%)' },
        '80%, 100%': { transform: 'translateX(120%)' },
    },
    '@media (prefers-reduced-motion: reduce)': {
        '&::after': { animation: 'none', transform: 'translateX(-30%)', opacity: 0.5 },
    },
} as const;
