export type EveningAnswer = 'GOOD' | 'STRESSFUL' | 'MISSED' | 'OUT';
export type OneThingPlan = 'NOW' | 'TOMORROW';
export type EveningLanding = 'BED' | 'LONGER';

export interface EveningPreference {
    enabled: boolean;
    // Local wall-clock times, `HH:mm` or `HH:mm:ss`.
    startsAt: string;
    bedtime: string;
    timeZone: string;
}

export interface EveningEntry {
    answer: EveningAnswer | null;
    parkedNote: string | null;
    unwind: string | null;
    oneThing: string | null;
    oneThingPlan: OneThingPlan | null;
    landing: EveningLanding | null;
    followedUp: boolean;
}

export interface EveningState {
    date: string;
    preference: EveningPreference;
    evening: EveningEntry | null;
    previous: EveningEntry | null;
}

export const EMPTY_EVENING: EveningEntry = {
    answer: null,
    parkedNote: null,
    unwind: null,
    oneThing: null,
    oneThingPlan: null,
    landing: null,
    followedUp: false,
};
