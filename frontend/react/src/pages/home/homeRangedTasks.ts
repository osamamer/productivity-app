import { getAuthCacheScope } from '../../services/utils/authHeaders';

/**
 * Whether Home lists tasks that may be done on any day of a range before their last day. Kept on
 * this device, like the task order. On its last day a ranged task always shows.
 */
function storageKey(): string {
    return `claritard:${getAuthCacheScope()}:home-show-ranged-tasks`;
}

export function readShowRangedTasks(): boolean {
    try {
        return window.localStorage.getItem(storageKey()) !== 'false';
    } catch (error) {
        console.warn('Unable to read the Home ranged task choice from local storage.', error);
        return true;
    }
}

export function saveShowRangedTasks(show: boolean): void {
    try {
        window.localStorage.setItem(storageKey(), String(show));
    } catch (error) {
        console.warn('Unable to save the Home ranged task choice to local storage.', error);
    }
}
