import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';

import { api } from '@/services/api';
import type { UserPreferences } from '@/types/models';

type CompletedTaskPreferences = { showCompleted: boolean; hideToday: boolean };

const DEFAULTS: CompletedTaskPreferences = { showCompleted: true, hideToday: false };

function storageKey(userId: string | undefined): string {
  return `solife.${userId ?? 'signed-out'}.completed-task-preferences`;
}

/**
 * Which completed tasks are shown. The account holds the settings, shared with the web; the copy on the device
 * only fills the time before the account's answer arrives.
 */
export function useCompletedTaskPreferences(userId: string | undefined) {
  const [preferences, setPreferences] = useState(DEFAULTS);
  const preferencesRef = useRef(DEFAULTS);
  const changeRef = useRef(0);
  const savesRef = useRef(0);

  const apply = useCallback((next: CompletedTaskPreferences) => {
    preferencesRef.current = next;
    setPreferences(next);
  }, []);

  const store = useCallback((next: CompletedTaskPreferences) => {
    void AsyncStorage.setItem(storageKey(userId), JSON.stringify(next))
      .catch(cause => console.warn('Could not keep completed-task preferences on the device:', cause));
  }, [userId]);

  useEffect(() => {
    let active = true;
    const changeAtStart = changeRef.current;
    void AsyncStorage.getItem(storageKey(userId)).then(value => {
      if (active && changeRef.current === changeAtStart) apply(value ? { ...DEFAULTS, ...JSON.parse(value) } : DEFAULTS);
    }).catch(cause => console.warn('Could not load completed-task preferences:', cause));
    return () => { active = false; };
  }, [apply, userId]);

  const latestCompletedChange = useCallback(() => changeRef.current, []);

  /** `requestedAt` is `latestCompletedChange()` from when the read began; a newer change here wins over it. */
  const applyFromAccount = useCallback((account: UserPreferences, requestedAt: number) => {
    if (changeRef.current !== requestedAt || savesRef.current > 0) return;
    changeRef.current += 1;
    const next = {
      showCompleted: account.showCompletedHomeTasks ?? DEFAULTS.showCompleted,
      hideToday: account.excludeTodayCompletedTasks ?? DEFAULTS.hideToday,
    };
    apply(next);
    store(next);
  }, [apply, store]);

  const change = useCallback(async (next: CompletedTaskPreferences, updates: Partial<UserPreferences>) => {
    const previous = preferencesRef.current;
    changeRef.current += 1;
    apply(next);
    store(next);
    savesRef.current += 1;
    try {
      await api.preferences.update(updates);
    } catch (cause) {
      if (savesRef.current === 1) {
        apply(previous);
        store(previous);
      }
      throw cause;
    } finally {
      savesRef.current -= 1;
      // A read that began during the save may have missed it.
      changeRef.current += 1;
    }
  }, [apply, store]);

  const setShowCompletedTasks = useCallback((value: boolean) => (
    change({ ...preferencesRef.current, showCompleted: value }, { showCompletedHomeTasks: value })
  ), [change]);
  const setHideTodayCompletedTasks = useCallback((value: boolean) => (
    change({ ...preferencesRef.current, hideToday: value }, { excludeTodayCompletedTasks: value })
  ), [change]);

  return {
    showCompletedTasks: preferences.showCompleted,
    setShowCompletedTasks,
    hideTodayCompletedTasks: preferences.hideToday,
    setHideTodayCompletedTasks,
    latestCompletedChange,
    applyFromAccount,
  };
}
