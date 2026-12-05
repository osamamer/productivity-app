import { useCallback, useEffect, useState } from 'react';
import { useAppRefresh } from '../../../hooks/useAppRefresh';
import { mentalThreadService } from '../../../services/api/mentalThreadService';
import type { MentalThread } from '../../../types/MentalThread';

/**
 * Mental threads for Home, from the copy the app already warmed (open and closed, the same cache
 * key the threads page uses), refreshed with the app's heartbeat.
 */
export function useOpenThreads(): MentalThread[] {
    const [threads, setThreads] = useState<MentalThread[]>(() => mentalThreadService.getCachedThreads(true) ?? []);
    const refresh = useCallback(() => {
        mentalThreadService.getThreads(true)
            .then(loaded => setThreads(previous => (previous === loaded ? previous : loaded)))
            .catch(error => console.error('Could not load mental threads for Home:', error));
    }, []);
    useEffect(refresh, [refresh]);
    useAppRefresh(refresh);
    return threads;
}
