import { useState } from 'react';

const KEY = 'claritard:home-first-open';
// Long enough that switching modes or reloading soon after keeps the welcome.
const WELCOME_MS = 30 * 60_000;

function localDay(date: Date): string {
    return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

/** Whether Home was first opened today less than half an hour ago, on this device. */
export function firstOpenToday(now: Date): boolean {
    try {
        const stored = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as { day?: string; at?: number } | null;
        if (stored?.day === localDay(now) && typeof stored.at === 'number') return now.getTime() - stored.at < WELCOME_MS;
        window.localStorage.setItem(KEY, JSON.stringify({ day: localDay(now), at: now.getTime() }));
        return true;
    } catch {
        return false;
    }
}

/** `firstOpenToday`, decided once when Home mounts. */
export function useFirstOpenToday(): boolean {
    const [first] = useState(() => firstOpenToday(new Date()));
    return first;
}
