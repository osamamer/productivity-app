/**
 * A short "it's planned" message for actions whose card goes away once they are done, such as
 * planning something for tomorrow from a nudge or the evening check. `PlannedSnackbar` shows it.
 */
export type PlannedNotice = { id: number; text: string };

let current: PlannedNotice | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

function emit() {
    listeners.forEach(listener => listener());
}

export const plannedNotice = {
    get: (): PlannedNotice | null => current,
    subscribe(listener: () => void): () => void {
        listeners.add(listener);
        return () => listeners.delete(listener);
    },
    show(text: string) {
        current = { id: nextId++, text };
        emit();
    },
    dismiss(id: number) {
        if (current?.id !== id) return;
        current = null;
        emit();
    },
};

/** “Name” is planned for tomorrow at 10:00. */
export function plannedForTomorrowText(name: string, schedule: string): string {
    return `“${name}” is planned for tomorrow at ${schedule.slice(11, 16)}.`;
}
