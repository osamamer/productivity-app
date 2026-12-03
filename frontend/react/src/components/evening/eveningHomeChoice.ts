import type { HomeMode } from '../../pages/home/homeMode';

const KEY = 'claritard:evening-home';

/** What was picked on the evening's welcome, kept on this device for that evening only. */
export interface EveningHomeChoice {
    date: string;
    mode: HomeMode;
    // The bedtime question was answered or passed over, so it does not come back.
    landingSeen: boolean;
}

function read(): EveningHomeChoice | null {
    try {
        const stored = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as EveningHomeChoice | null;
        return stored && typeof stored.date === 'string' ? stored : null;
    } catch {
        return null;
    }
}

export function eveningHomeChoice(date: string): EveningHomeChoice | null {
    const stored = read();
    return stored?.date === date ? stored : null;
}

export function saveEveningHomeChoice(date: string, updates: Partial<Omit<EveningHomeChoice, 'date'>>): EveningHomeChoice {
    const next: EveningHomeChoice = { mode: 'leisure', landingSeen: false, ...eveningHomeChoice(date), ...updates, date };
    window.localStorage.setItem(KEY, JSON.stringify(next));
    return next;
}
