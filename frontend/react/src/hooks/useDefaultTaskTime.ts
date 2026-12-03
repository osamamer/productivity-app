import { useSyncExternalStore } from 'react';
import { getRuntimeUserPreference, subscribeToUserPreferences } from '../services/userPreferenceStore';

/** The account's `HH:mm` for tasks given a day but no time (Settings → Tasks). */
export function useDefaultTaskTime(): string {
    return useSyncExternalStore(subscribeToUserPreferences, () => getRuntimeUserPreference('defaultTaskTime'));
}
