import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, PropsWithChildren, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { setAudioFeedbackEnabled } from '@/lib/audioFeedback';
import { api } from '@/services/api';
import { useCompletedTaskPreferences } from '@/hooks/useCompletedTaskPreferences';
import { useAuth } from './AuthProvider';
import { DEFAULT_TASK_TIME } from '../../../shared/whenDraft';

type PreferencesValue = {
  showCompletedTasks: boolean;
  setShowCompletedTasks: (value: boolean) => Promise<void>;
  /** With completed tasks hidden, whether Home also hides those done today. */
  hideTodayCompletedTasks: boolean;
  setHideTodayCompletedTasks: (value: boolean) => Promise<void>;
  showClosedMentalThreads: boolean;
  setShowClosedMentalThreads: (value: boolean) => void;
  showTodaySnapshot: boolean;
  setShowTodaySnapshot: (value: boolean) => void;
  showTodayEvents: boolean;
  setShowTodayEvents: (value: boolean) => void;
  homeDisplayPreferencesReady: boolean;
  homeDayEndHour: number;
  homeDayEndHourReady: boolean;
  setHomeDayEndHour: (value: number) => Promise<void>;
  /** `HH:mm` a task gets when it is given a day but no time. */
  defaultTaskTime: string;
  setDefaultTaskTime: (value: string) => Promise<void>;
  soundEffectsEnabled: boolean;
  setSoundEffectsEnabled: (value: boolean) => void;
};

const PreferencesContext = createContext<PreferencesValue | null>(null);

function soundEffectsStorageKey(userId: string | undefined): string {
  return `solife.${userId ?? 'signed-out'}.sound-effects`;
}

function showClosedMentalThreadsStorageKey(userId: string | undefined): string {
  return `solife.${userId ?? 'signed-out'}.show-closed-mental-threads`;
}

function showTodaySnapshotStorageKey(userId: string | undefined): string {
  return `solife.${userId ?? 'signed-out'}.show-today-snapshot`;
}

function homeDayEndHourStorageKey(userId: string): string {
  return `solife.${userId}.home-day-end-hour`;
}

function showTodayEventsStorageKey(userId: string | undefined): string {
  return `solife.${userId ?? 'signed-out'}.show-today-events`;
}

export function PreferencesProvider({ children }: PropsWithChildren) {
  const { user } = useAuth();
  const todaySnapshotKey = showTodaySnapshotStorageKey(user?.id);
  const todayEventsKey = showTodayEventsStorageKey(user?.id);
  const completedTaskPreferences = useCompletedTaskPreferences(user?.id);
  const { applyFromAccount, latestCompletedChange } = completedTaskPreferences;
  const { showCompletedTasks, setShowCompletedTasks, hideTodayCompletedTasks, setHideTodayCompletedTasks } = completedTaskPreferences;
  const [showClosedMentalThreads, setShowClosedMentalThreadsState] = useState(false);
  const [showTodaySnapshot, setShowTodaySnapshotState] = useState(true);
  const [showTodayEvents, setShowTodayEventsState] = useState(true);
  const [loadedHomeDisplayPreferencesKey, setLoadedHomeDisplayPreferencesKey] = useState<string | null>(null);
  const [soundEffectsEnabled, setSoundEffectsEnabledState] = useState(true);
  const [homeDayEndHour, setHomeDayEndHourState] = useState(0);
  const [defaultTaskTime, setDefaultTaskTimeState] = useState(DEFAULT_TASK_TIME);
  const [loadedHomeDayEndHourUserId, setLoadedHomeDayEndHourUserId] = useState<string | null>(null);
  const homeDayEndHourRequestIdRef = useRef(0);
  const confirmedHomeDayEndHourRef = useRef(0);
  const homeDayEndHourSaveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const activeUserIdRef = useRef(user?.id);
  const accountDayEndHourUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    activeUserIdRef.current = user?.id;
  }, [user?.id]);

  useEffect(() => {
    const userId = user?.id;
    let active = true;
    if (!userId) {
      homeDayEndHourRequestIdRef.current += 1;
      const resetTimer = setTimeout(() => {
        setHomeDayEndHourState(0);
        setDefaultTaskTimeState(DEFAULT_TASK_TIME);
        confirmedHomeDayEndHourRef.current = 0;
        setLoadedHomeDayEndHourUserId(null);
      }, 0);
      return () => clearTimeout(resetTimer);
    }
    const refresh = async () => {
      const requestId = ++homeDayEndHourRequestIdRef.current;
      try {
        await homeDayEndHourSaveQueueRef.current;
        const completedChange = latestCompletedChange();
        const preferences = await api.preferences.get();
        if (active) applyFromAccount(preferences, completedChange);
        if (active) setDefaultTaskTimeState(preferences.defaultTaskTime?.slice(0, 5) || DEFAULT_TASK_TIME);
        if (active && homeDayEndHourRequestIdRef.current === requestId) {
          const value = preferences.homeDayEndHour ?? 0;
          confirmedHomeDayEndHourRef.current = value;
          accountDayEndHourUserIdRef.current = userId;
          setHomeDayEndHourState(value);
          setLoadedHomeDayEndHourUserId(userId);
          void AsyncStorage.setItem(homeDayEndHourStorageKey(userId), String(value))
            .catch(cause => console.warn('Could not keep the day end hour on the device:', cause));
        }
      } catch (cause) {
        console.error('Could not load mobile day end preference:', cause);
        if (active && homeDayEndHourRequestIdRef.current === requestId) setLoadedHomeDayEndHourUserId(userId);
      }
    };
    // The copy on the device lets tasks load at once, instead of after the account's answer.
    void AsyncStorage.getItem(homeDayEndHourStorageKey(userId)).then(stored => {
      const value = stored === null ? NaN : Number(stored);
      if (!active || accountDayEndHourUserIdRef.current === userId || !Number.isInteger(value)) return;
      confirmedHomeDayEndHourRef.current = value;
      setHomeDayEndHourState(value);
      setLoadedHomeDayEndHourUserId(userId);
    }).catch(cause => console.warn('Could not read the day end hour kept on the device:', cause));
    void refresh();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh();
    });
    return () => {
      active = false;
      homeDayEndHourRequestIdRef.current += 1;
      subscription.remove();
    };
  }, [applyFromAccount, latestCompletedChange, user?.id]);

  useEffect(() => {
    let active = true;
    void AsyncStorage.multiGet([todaySnapshotKey, todayEventsKey]).then(values => {
      if (!active) return;
      setShowTodaySnapshotState(values[0]?.[1] !== 'false');
      setShowTodayEventsState(values[1]?.[1] !== 'false');
      setLoadedHomeDisplayPreferencesKey(todaySnapshotKey);
    }).catch(cause => {
      console.warn('Could not load mobile home display preferences:', cause);
      if (!active) return;
      setShowTodaySnapshotState(true);
      setShowTodayEventsState(true);
      setLoadedHomeDisplayPreferencesKey(todaySnapshotKey);
    });
    return () => { active = false; };
  }, [todayEventsKey, todaySnapshotKey]);

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(showClosedMentalThreadsStorageKey(user?.id)).then(value => {
      if (active) setShowClosedMentalThreadsState(value === 'true');
    }).catch(cause => console.warn('Could not load mobile mental thread preferences:', cause));
    return () => { active = false; };
  }, [user?.id]);

  useEffect(() => {
    let active = true;
    setAudioFeedbackEnabled(true);
    void AsyncStorage.getItem(soundEffectsStorageKey(user?.id)).then(value => {
      if (!active) return;
      const enabled = value !== 'false';
      setSoundEffectsEnabledState(enabled);
      setAudioFeedbackEnabled(enabled);
    }).catch(cause => console.warn('Could not load mobile sound effects preference:', cause));
    return () => { active = false; };
  }, [user?.id]);

  const setShowClosedMentalThreads = useCallback((value: boolean) => {
    setShowClosedMentalThreadsState(value);
    void AsyncStorage.setItem(showClosedMentalThreadsStorageKey(user?.id), String(value)).catch(cause => {
      console.warn('Could not save mobile mental thread preferences:', cause);
    });
  }, [user?.id]);

  const setShowTodaySnapshot = useCallback((value: boolean) => {
    setShowTodaySnapshotState(value);
    void AsyncStorage.setItem(todaySnapshotKey, String(value)).catch(cause => {
      console.warn('Could not save mobile Today at a glance preference:', cause);
    });
  }, [todaySnapshotKey]);

  const setShowTodayEvents = useCallback((value: boolean) => {
    setShowTodayEventsState(value);
    void AsyncStorage.setItem(todayEventsKey, String(value)).catch(cause => {
      console.warn('Could not save mobile Today events preference:', cause);
    });
  }, [todayEventsKey]);

  const setHomeDayEndHour = useCallback(async (value: number) => {
    const userId = user?.id;
    const requestId = ++homeDayEndHourRequestIdRef.current;
    setHomeDayEndHourState(value);
    const save = homeDayEndHourSaveQueueRef.current
      .then(() => {
        if (activeUserIdRef.current !== userId) throw new Error('Account changed before the setting was saved');
        return api.preferences.update({ homeDayEndHour: value });
      });
    homeDayEndHourSaveQueueRef.current = save.then(() => undefined, () => undefined);
    try {
      const updated = await save;
      if (activeUserIdRef.current === userId) {
        confirmedHomeDayEndHourRef.current = updated.homeDayEndHour ?? value;
        if (userId) {
          void AsyncStorage.setItem(homeDayEndHourStorageKey(userId), String(confirmedHomeDayEndHourRef.current))
            .catch(cause => console.warn('Could not keep the day end hour on the device:', cause));
        }
      }
      if (activeUserIdRef.current === userId && homeDayEndHourRequestIdRef.current === requestId) {
        setHomeDayEndHourState(confirmedHomeDayEndHourRef.current);
      }
    } catch (cause) {
      if (activeUserIdRef.current === userId && homeDayEndHourRequestIdRef.current === requestId) {
        setHomeDayEndHourState(confirmedHomeDayEndHourRef.current);
      }
      throw cause;
    }
  }, [user?.id]);

  const setDefaultTaskTime = useCallback(async (value: string) => {
    const previous = defaultTaskTime;
    setDefaultTaskTimeState(value);
    try {
      const updated = await api.preferences.update({ defaultTaskTime: value });
      setDefaultTaskTimeState(updated.defaultTaskTime?.slice(0, 5) || value);
    } catch (cause) {
      setDefaultTaskTimeState(previous);
      throw cause;
    }
  }, [defaultTaskTime]);

  const setSoundEffectsEnabled = useCallback((value: boolean) => {
    setSoundEffectsEnabledState(value);
    setAudioFeedbackEnabled(value);
    void AsyncStorage.setItem(soundEffectsStorageKey(user?.id), String(value)).catch(cause => {
      console.warn('Could not save mobile sound effects preference:', cause);
    });
  }, [user?.id]);

  const value = useMemo(() => ({
    showCompletedTasks,
    setShowCompletedTasks,
    hideTodayCompletedTasks,
    setHideTodayCompletedTasks,
    showClosedMentalThreads,
    setShowClosedMentalThreads,
    showTodaySnapshot,
    setShowTodaySnapshot,
    showTodayEvents,
    setShowTodayEvents,
    homeDisplayPreferencesReady: loadedHomeDisplayPreferencesKey === todaySnapshotKey
      && Boolean(user?.id) && loadedHomeDayEndHourUserId === user?.id,
    homeDayEndHour,
    homeDayEndHourReady: Boolean(user?.id) && loadedHomeDayEndHourUserId === user?.id,
    setHomeDayEndHour,
    defaultTaskTime,
    setDefaultTaskTime,
    soundEffectsEnabled,
    setSoundEffectsEnabled,
  }), [defaultTaskTime, setDefaultTaskTime, homeDayEndHour, loadedHomeDayEndHourUserId, loadedHomeDisplayPreferencesKey, hideTodayCompletedTasks, setHideTodayCompletedTasks, setHomeDayEndHour, setShowClosedMentalThreads, setShowCompletedTasks, setSoundEffectsEnabled, setShowTodayEvents, setShowTodaySnapshot, showClosedMentalThreads, showCompletedTasks, showTodayEvents, showTodaySnapshot, soundEffectsEnabled, todaySnapshotKey, user?.id]);
  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesValue {
  const value = useContext(PreferencesContext);
  if (!value) throw new Error('usePreferences must be used inside PreferencesProvider');
  return value;
}
