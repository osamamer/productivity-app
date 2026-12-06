const STORAGE_KEY = 'homeThreadsHidden';

/** Whether Home's hanging threads are hidden, on this device. */
export function homeThreadsHidden(): boolean {
    try {
        return localStorage.getItem(STORAGE_KEY) === 'true';
    } catch {
        return false;
    }
}

export function setHomeThreadsHidden(hidden: boolean): void {
    try {
        if (hidden) localStorage.setItem(STORAGE_KEY, 'true');
        else localStorage.removeItem(STORAGE_KEY);
    } catch (error) {
        console.error('Could not remember whether Home threads are hidden:', error);
    }
}
