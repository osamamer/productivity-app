import { useCallback, useEffect, useState } from 'react';
import { homeTaskSortFor, readHomeTaskSortState, saveHomeTaskSortState, type HomeTaskSort } from './homeTaskSort';

/**
 * How Home sorts today's tasks. Dragging switches to the custom order for that Home day; the next
 * day starts with the automatic sort chosen last. Kept on this device only.
 */
export function useHomeTaskSort(homeDayKey: string) {
    const [state, setState] = useState(readHomeTaskSortState);

    useEffect(() => saveHomeTaskSortState(state), [state]);

    const chooseSort = useCallback((sort: HomeTaskSort) => {
        setState(previous => sort === 'custom'
            ? { ...previous, customSelected: true }
            : { ...previous, automatic: sort, customSelected: false });
    }, []);

    const switchToCustom = useCallback(() => {
        setState(previous => ({ ...previous, customDayKey: homeDayKey, customSelected: true }));
    }, [homeDayKey]);

    return {
        sort: homeTaskSortFor(state, homeDayKey),
        customAvailable: state.customDayKey === homeDayKey,
        chooseSort,
        switchToCustom,
    };
}
