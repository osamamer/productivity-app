// Which apps count as drifting is kept on this computer, like the screen time it is compared with.
const KEY = 'claritard:drift-apps';

export function getDriftApps(): string[] {
    try {
        const saved: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '[]');
        return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : [];
    } catch (error) {
        console.error('Could not read the drifting apps:', error);
        return [];
    }
}

export function saveDriftApps(appIds: string[]): void {
    window.localStorage.setItem(KEY, JSON.stringify(appIds));
}
