import type { Theme } from '@mui/material/styles';
import { effectiveStatMorality, getBooleanChoiceColor, getStatFeedback, getStatFeedbackColor } from '../../services/statFeedback';
import { timeValueToScale } from '../../services/utils/statValues';
import type { StatDefinition, StatEntryStatus } from '../../types/Stats';
import { statValueColor } from './statVisualization';

const THRESHOLD_COLOR_TRANSITION = 0.75;

function getThresholdGoodnessRatio(
    value: number,
    threshold: number,
    morality: 'GOOD' | 'BAD',
): number {
    if (threshold > 0) {
        if (morality === 'GOOD') return value / threshold;
        return value <= 0 ? 3 : threshold / value;
    }

    const improvement = morality === 'GOOD'
        ? value - threshold
        : threshold - value;
    return 1 + improvement / Math.max(Math.abs(threshold), 1);
}

function getTimeThresholdGoodnessRatio(
    def: StatDefinition,
    value: number,
    threshold: number,
    morality: 'GOOD' | 'BAD',
): number {
    const scaledThreshold = timeValueToScale(def, threshold);
    const scaledValue = timeValueToScale(def, value);
    if (morality === 'BAD') return scaledThreshold === 0 ? 2 : scaledValue / scaledThreshold;
    return scaledThreshold === 0
        ? scaledValue === 0 ? 2 : 0
        : scaledThreshold / Math.max(scaledValue, 1);
}

function thresholdGoodnessRatio(def: StatDefinition, value: number): number | null {
    if ((def.type !== 'NUMBER' && def.type !== 'RANGE' && def.type !== 'TIME' && def.type !== 'DURATION')
        || def.goodThreshold == null
        || !Number.isFinite(def.goodThreshold)) {
        return null;
    }

    const morality = effectiveStatMorality(def);
    if (morality !== 'GOOD' && morality !== 'BAD') return null;

    return def.type === 'TIME'
        ? getTimeThresholdGoodnessRatio(def, value, def.goodThreshold, morality)
        : getThresholdGoodnessRatio(value, def.goodThreshold, morality);
}

/**
 * Where a judged value sits between its target and far off it: progress 0 is at the target,
 * 1 is well past it, either way (good is true when past it on the good side).
 */
function thresholdPlacement(def: StatDefinition, value: number): { good: boolean; progress: number } | null {
    const goodnessRatio = thresholdGoodnessRatio(def, value);
    if (goodnessRatio == null) return null;
    return {
        good: goodnessRatio >= 1,
        progress: Math.min(1, Math.abs(goodnessRatio - 1) / THRESHOLD_COLOR_TRANSITION),
    };
}

// The yellow of "right at the target" is light, so values near it get dark text.
const DARK_TEXT_PROGRESS = 0.72;

function getThresholdCircleBg(def: StatDefinition, value: number, theme: Theme): string | null {
    const placement = thresholdPlacement(def, value);
    if (!placement) return null;
    const directionColor = placement.good ? theme.palette.success.dark : theme.palette.error.dark;
    const thresholdColor = `color-mix(in srgb, ${theme.palette.info.medium ?? theme.palette.warning.main} 78%, ${theme.palette.common.black} 22%)`;
    return `color-mix(in srgb, ${directionColor} ${placement.progress * 100}%, ${thresholdColor} ${(1 - placement.progress) * 100}%)`;
}

/** Text that stays readable on `statDayColor`. */
export function statDayTextColor(def: StatDefinition, value: number, theme: Theme): string {
    const placement = thresholdPlacement(def, value);
    if (placement && placement.progress < DARK_TEXT_PROGRESS) return theme.palette.grey[900];
    return def.type === 'TIME' || def.type === 'DURATION'
        ? theme.palette.common.white
        : theme.palette.text.primary;
}

/**
 * The colour of a logged value, shared by the recent circles and the calendar's days so one value
 * never shows in two colours. May be a `color-mix()`, which MUI's `alpha()` cannot parse.
 */
export function statDayColor(
    def: StatDefinition,
    value: number | undefined,
    theme: Theme,
    status: StatEntryStatus = 'RECORDED',
): string {
    if (value === undefined) return theme.palette.action.disabledBackground;
    if (def.type === 'BOOLEAN') {
        return theme.palette[getBooleanChoiceColor(def, value === 1 ? 1 : 0, status)].main;
    }

    const thresholdCircleBg = getThresholdCircleBg(def, value, theme);
    if (thresholdCircleBg) return thresholdCircleBg;

    const feedback = getStatFeedback(def, value);
    if (feedback === 'CELEBRATE') return theme.palette.success.main;
    if (feedback === 'SAD') return theme.palette.error.main;

    if (effectiveStatMorality(def) === 'NEUTRAL') {
        switch (def.type) {
            case 'RANGE': {
                const t = Math.max(0, Math.min(1, (value - def.minValue!) / (def.maxValue! - def.minValue!)));
                return `color-mix(in srgb, ${theme.palette.secondary.main} ${(1 - t) * 100}%, ${theme.palette.primary.main} ${t * 100}%)`;
            }
            default:
                break;
        }
    }

    switch (def.type) {
        case 'RANGE': {
            const t = Math.max(0, Math.min(1, (value - def.minValue!) / (def.maxValue! - def.minValue!)));
            return `hsl(${Math.round(t * 120)}, 65%, 42%)`;
        }
        case 'TIME':
        case 'DURATION':
            return statValueColor(def, value, theme);
        case 'NUMBER':
        default:
            return theme.palette.mode === 'dark'
                ? 'rgba(255,255,255,0.08)'
                : 'rgba(0,0,0,0.07)';
    }
}

/** What feedback after logging is drawn in: the colour the day then shows. */
export function statFeedbackColor(definition: StatDefinition, value: number, theme: Theme): string | undefined {
    return definition.type === 'BOOLEAN'
        ? getStatFeedbackColor(definition, value, theme)
        : statDayColor(definition, value, theme);
}
