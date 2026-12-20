import { StatDefinition, StatEntryStatus, StatFeedback, StatMorality } from '../types/Stats';
import type { Theme } from '@mui/material/styles';
import { playAudioFeedback } from './audioFeedback';
import {
    affirmStatLogged,
    afterNextPaint,
    celebrateStatLogged,
    pulseStatLogged,
    reprimandStatLogged,
    type StatFeedbackMark,
} from './statCelebration';
import type { CelebrationAnchor } from './statCelebration';
import { isTimeAtOrAfterThreshold, isTimeAtOrBeforeThreshold } from './utils/statValues';

type StatFeedbackOptions = {
    positiveEffect?: 'confetti' | 'pulse';
    color?: string;
};

export function effectiveStatMorality(definition: StatDefinition): StatMorality {
    return definition.morality ?? 'NEUTRAL';
}

export function isNotPlanned(status?: StatEntryStatus): boolean {
    return status === 'NOT_PLANNED';
}

function meetsGoodThreshold(definition: StatDefinition, value: number): boolean | null {
    if (definition.type === 'BOOLEAN') {
        const morality = effectiveStatMorality(definition);
        return morality === 'GOOD' || morality === 'NICE_TO_HAVE'
            ? value === 1
            : value === 0;
    }

    if (definition.goodThreshold == null) return null;
    if (definition.type === 'TIME') {
        const meetsTimeThreshold = effectiveStatMorality(definition) === 'BAD'
            ? isTimeAtOrAfterThreshold
            : isTimeAtOrBeforeThreshold;
        return meetsTimeThreshold(definition, value, definition.goodThreshold);
    }

    return effectiveStatMorality(definition) === 'GOOD'
        ? value >= definition.goodThreshold
        : value <= definition.goodThreshold;
}

/** Neutral or unconfigured stats stay quiet; every judged result gets a clear outcome. */
export function getStatFeedback(definition: StatDefinition, value: number): StatFeedback {
    const morality = effectiveStatMorality(definition);
    if (morality === 'NEUTRAL'
        || (definition.type !== 'BOOLEAN' && (morality === 'NICE_TO_HAVE' || morality === 'NICE_TO_AVOID'))) {
        return 'NONE';
    }

    const isGood = meetsGoodThreshold(definition, value);
    if (isGood == null) return 'NONE';
    return isGood ? 'CELEBRATE' : 'SAD';
}

export function getBooleanChoiceColor(
    definition: StatDefinition,
    value: 0 | 1,
    status: StatEntryStatus = 'RECORDED',
): 'primary' | 'secondary' | 'success' | 'error' | 'notPlanned' {
    if (status === 'NOT_PLANNED') return 'notPlanned';
    if (effectiveStatMorality(definition) === 'NEUTRAL') {
        return value === 1 ? 'primary' : 'secondary';
    }

    const preferredChoice = getStatFeedback(definition, value) === 'CELEBRATE';
    const morality = effectiveStatMorality(definition);
    if (morality === 'NICE_TO_HAVE' || morality === 'NICE_TO_AVOID') {
        return preferredChoice ? 'success' : 'notPlanned';
    }
    return preferredChoice ? 'success' : 'error';
}

export function getBooleanChoiceTextColor(
    definition: StatDefinition,
    value: 0 | 1,
): 'white' | 'notPlanned.contrastText' {
    return getBooleanChoiceColor(definition, value) === 'notPlanned'
        ? 'notPlanned.contrastText'
        : 'white';
}

export function getStatFeedbackColor(
    definition: StatDefinition,
    value: number,
    theme: Theme,
): string | undefined {
    const feedback = getStatFeedback(definition, value);
    if (feedback === 'NONE') return undefined;

    if (definition.type === 'BOOLEAN') {
        return theme.palette[getBooleanChoiceColor(definition, value === 1 ? 1 : 0)].main;
    }

    return feedback === 'CELEBRATE'
        ? theme.palette.success.main
        : theme.palette.error.main;
}

function getStatFeedbackMark(definition: StatDefinition, value: number): StatFeedbackMark | null {
    return definition.type === 'BOOLEAN'
        ? value === 1 ? 'check' : 'cross'
        : null;
}

export function showStatFeedback(
    definition: StatDefinition,
    value: number,
    anchor?: CelebrationAnchor | null,
    options: StatFeedbackOptions = {},
): void {
    const feedback = getStatFeedback(definition, value);
    const mark = getStatFeedbackMark(definition, value);
    const pulseWithSound = (sound: 'statGood' | 'statBad') => afterNextPaint(() => {
        playAudioFeedback(sound);
        pulseStatLogged(anchor, options.color);
    });
    if (feedback === 'CELEBRATE') {
        if (options.positiveEffect === 'pulse' && !mark) {
            pulseWithSound('statGood');
            return;
        }
        playAudioFeedback('statGood');
        if (options.positiveEffect === 'pulse' && mark) affirmStatLogged(anchor, { mark, color: options.color });
        else celebrateStatLogged(anchor);
    }
    const morality = effectiveStatMorality(definition);
    const nicePreference = morality === 'NICE_TO_HAVE' || morality === 'NICE_TO_AVOID';
    if (feedback === 'SAD' && !nicePreference) {
        if (!mark) {
            pulseWithSound('statBad');
            return;
        }
        playAudioFeedback('statBad');
        reprimandStatLogged(anchor, { mark, color: options.color });
    }
}
