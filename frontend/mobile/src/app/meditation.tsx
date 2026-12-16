import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useNavigation } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Easing, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

import { MeditationStats } from '@/components/meditation/MeditationStats';
import { AppButton } from '@/components/ui/AppButton';
import { AppPopup, PopupActions } from '@/components/ui/AppPopup';
import { AppSlider } from '@/components/ui/AppSlider';
import { AppText } from '@/components/ui/AppText';
import { Card } from '@/components/ui/Card';
import { ModalSheet } from '@/components/ui/ModalSheet';
import { Screen } from '@/components/ui/Screen';
import { SilentPressable } from '@/components/ui/SilentPressable';
import { SkeletonBlock, SkeletonPulse } from '@/components/ui/Skeleton';
import { ErrorView } from '@/components/ui/StateView';
import { useAsyncData } from '@/hooks/useAsyncData';
import { useMeditationAudio } from '@/hooks/useMeditationAudio';
import { invalidatePages, readPage, writePage } from '@/lib/pageCache';
import { DEFAULT_MEDITATION_SETTINGS, loadMeditationSettings, meditationSettingsStorageKey, type MeditationSettings } from '@/services/meditationSettings';
import { clock } from '@/lib/date';
import { MEDITATION_SOUND_OPTIONS, type MeditationSoundId } from '@/lib/meditationAudio';
import { reportError } from '@/lib/errors';
import { useAuth } from '@/providers/AuthProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { api } from '@/services/api';
import { loadActiveMeditationSession } from '@/services/pageResources';
import type { MeditationSession } from '@/types/models';

const MIN_SESSION_MINUTES = 1;
const MAX_SESSION_MINUTES = 60;
const DURATION_ITEM_HEIGHT = 44;
const DURATION_VISIBLE_ITEMS = 5;
const DURATION_CENTER_INDEX = Math.floor(DURATION_VISIBLE_ITEMS / 2);
const MIN_MOOD = 1;
const MAX_MOOD = 10;
const SESSION_SYNC_INTERVAL_MS = 5_000;
const SOUND_ICONS: Record<MeditationSoundId, keyof typeof Ionicons.glyphMap> = {
  rain: 'rainy-outline',
  ocean: 'water-outline',
  forest: 'leaf-outline',
  bowls: 'musical-notes-outline',
};

function durationInSeconds(value: MeditationSession['totalSessionTime']): number {
  if (typeof value === 'number') return Math.max(0, Math.floor(value));
  if (Array.isArray(value)) return Math.max(0, Math.floor(value[0] + value[1] / 1_000_000_000));
  if (typeof value !== 'string') return 0;
  const match = value.match(/^PT(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
  if (!match) return 0;
  return Math.max(0, Math.floor(
    Number(match[1] ?? 0) * 3_600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0),
  ));
}

function elapsedSince(timestamp: string, now: number): number {
  const candidates = [new Date(timestamp).getTime()];
  // The backend currently returns LocalDateTime without an offset. Try UTC too so
  // a phone in a different timezone does not treat a running session as future.
  if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(timestamp)) {
    candidates.push(new Date(`${timestamp}Z`).getTime());
  }
  const elapsed = candidates
    .filter(candidate => Number.isFinite(candidate) && candidate <= now)
    .map(candidate => now - candidate);
  return elapsed.length > 0 ? Math.min(...elapsed) : 0;
}

interface ClientRunningAnchor {
  sessionId: string;
  startedAt: number;
}

function elapsedSeconds(session: MeditationSession, now: number, clientAnchor: ClientRunningAnchor | null): number {
  const saved = durationInSeconds(session.totalSessionTime);
  if (!session.running) return saved;
  if (clientAnchor?.sessionId === session.id) {
    return saved + Math.floor(Math.max(0, now - clientAnchor.startedAt) / 1_000);
  }
  if (!session.lastUnpauseTime) return saved;
  return saved + Math.floor(elapsedSince(session.lastUnpauseTime, now) / 1_000);
}

function createOptimisticSession(
  startedAt: number,
  moodBefore: number,
  numIntervalBells: number,
  intendedLength: number,
): MeditationSession {
  const timestamp = new Date(startedAt).toISOString();
  return {
    id: `optimistic-meditation-${startedAt}-${Math.random().toString(36).slice(2)}`,
    running: true,
    active: true,
    totalSessionTime: 0,
    startTime: timestamp,
    expiresAt: new Date(startedAt + MAX_SESSION_MINUTES * 60_000).toISOString(),
    lastUnpauseTime: timestamp,
    lastPauseTime: null,
    endTime: null,
    moodBefore,
    moodAfter: 0,
    numIntervalBells,
    intendedLength,
  };
}

function moodLabel(mood: number): string {
  if (mood <= 2) return 'Very low';
  if (mood <= 4) return 'Low';
  if (mood <= 6) return 'Okay';
  if (mood <= 8) return 'Good';
  return 'Very good';
}

function soundOption(sound: MeditationSoundId) {
  return MEDITATION_SOUND_OPTIONS.find(option => option.id === sound) ?? MEDITATION_SOUND_OPTIONS[0];
}

type OptionSheet = 'mood' | 'duration' | 'bells' | 'sound' | null;

function SessionOptionRow({
  icon,
  label,
  value,
  onPress,
  active = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  onPress: () => void;
  active?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <SilentPressable
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.optionRow,
        { backgroundColor: colors.background, borderColor: active ? colors.accent : colors.border },
        pressed && styles.pressed,
      ]}>
      <View style={[styles.optionIcon, { backgroundColor: colors.surfaceRaised }]}>
        <Ionicons name={icon} size={18} color={colors.accent} />
      </View>
      <AppText variant="label" style={styles.optionLabel}>{label}</AppText>
      <AppText variant="label" color={active ? 'accent' : 'muted'} style={styles.optionValue}>{value}</AppText>
      <Ionicons name="chevron-forward" size={17} color={colors.textMuted} />
    </SilentPressable>
  );
}

const DURATION_VALUES = Array.from(
  { length: MAX_SESSION_MINUTES - MIN_SESSION_MINUTES + 1 },
  (_, index) => index + MIN_SESSION_MINUTES,
);

function DurationPicker({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const { colors } = useAppTheme();
  const scrollRef = useRef<ScrollView>(null);
  const [previewValue, setPreviewValue] = useState(value);
  const lastPropValueRef = useRef<number | null>(null);

  useEffect(() => {
    const initialRender = lastPropValueRef.current === null;
    lastPropValueRef.current = value;

    const frame = requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({
        y: (value - MIN_SESSION_MINUTES) * DURATION_ITEM_HEIGHT,
        animated: !initialRender,
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);

  function valueAtOffset(offsetY: number): number {
    const index = Math.round(Math.max(0, offsetY) / DURATION_ITEM_HEIGHT);
    return Math.max(MIN_SESSION_MINUTES, Math.min(MAX_SESSION_MINUTES, index + MIN_SESSION_MINUTES));
  }

  function selectFromOffset(offsetY: number) {
    setPreviewValue(valueAtOffset(offsetY));
  }

  function selectFromScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const nextValue = valueAtOffset(event.nativeEvent.contentOffset.y);
    setPreviewValue(nextValue);
    onChange(nextValue);
  }

  function selectValue(minutes: number) {
    setPreviewValue(minutes);
    onChange(minutes);
    scrollRef.current?.scrollTo({ y: (minutes - MIN_SESSION_MINUTES) * DURATION_ITEM_HEIGHT, animated: true });
  }

  return (
    <View style={[styles.durationWheel, { backgroundColor: colors.background }]}>
      <ScrollView
        ref={scrollRef}
        nestedScrollEnabled
        snapToInterval={DURATION_ITEM_HEIGHT}
        snapToAlignment="start"
        decelerationRate="fast"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.durationOptions}
        scrollEventThrottle={16}
        onScroll={event => selectFromOffset(event.nativeEvent.contentOffset.y)}
        onScrollEndDrag={selectFromScroll}
        onMomentumScrollEnd={selectFromScroll}
      >
        {DURATION_VALUES.map(minutes => {
          const selected = minutes === previewValue;
          return (
            <SilentPressable
              key={minutes}
              accessibilityRole="button"
              accessibilityLabel={`${minutes} minutes`}
              accessibilityState={{ selected }}
              onPress={() => selectValue(minutes)}
              style={({ pressed }) => [
                styles.durationOption,
                { backgroundColor: selected ? colors.accentSoft : 'transparent' },
                pressed && styles.pressed,
              ]}
            >
              <AppText variant={selected ? 'heading' : 'body'} style={{ color: selected ? colors.accent : colors.textMuted, fontVariant: ['tabular-nums'] }}>
                {minutes}
              </AppText>
              {selected && <AppText variant="caption" color="accent">min</AppText>}
            </SilentPressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

function SoundChoices({ selected, onChange, compact = false }: {
  selected: MeditationSoundId;
  onChange: (sound: MeditationSoundId) => void;
  compact?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.soundGrid}>
      {MEDITATION_SOUND_OPTIONS.map(option => {
        const active = selected === option.id;
        return (
          <SilentPressable
            key={option.id}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option.id)}
            style={({ pressed }) => [
              styles.soundChoice,
              compact && styles.soundChoiceCompact,
              { backgroundColor: colors.background, borderColor: active ? colors.accent : colors.border },
              pressed && styles.pressed,
            ]}>
            <View style={[styles.soundIcon, { backgroundColor: colors.surfaceRaised }]}>
              <Ionicons name={SOUND_ICONS[option.id]} size={compact ? 17 : 19} color={colors.accent} />
            </View>
            <View style={styles.grow}>
              <AppText variant="label">{option.label}</AppText>
              {!compact && <AppText variant="caption" color="muted" numberOfLines={1}>{option.description}</AppText>}
            </View>
            {active && <Ionicons name="checkmark-circle" size={18} color={colors.accent} />}
          </SilentPressable>
        );
      })}
    </View>
  );
}

export default function MeditationScreen() {
  const { colors } = useAppTheme();
  const { user } = useAuth();
  const navigation = useNavigation();
  const resource = useAsyncData<MeditationSession | undefined>(loadActiveMeditationSession, 'meditation-active', true);
  const setSessionData = resource.setData;
  const { start: startAudio, changeSound, previewSound, pause: pauseAudio, resume: resumeAudio, stop: stopAudio, setMuted, playerElement } = useMeditationAudio();
  const settingsStorageKey = meditationSettingsStorageKey(user?.id);
  const cachedSettings = readPage<MeditationSettings>(settingsStorageKey)?.value;
  const [durationMinutes, setDurationMinutes] = useState(cachedSettings?.durationMinutes ?? DEFAULT_MEDITATION_SETTINGS.durationMinutes);
  const [moodBefore, setMoodBefore] = useState(5);
  const [moodAfter, setMoodAfter] = useState(5);
  const [recordedDuration, setRecordedDuration] = useState<'elapsed' | 'intended'>('elapsed');
  const [numIntervalBells, setNumIntervalBells] = useState(cachedSettings?.numIntervalBells ?? DEFAULT_MEDITATION_SETTINGS.numIntervalBells);
  const [selectedSound, setSelectedSound] = useState<MeditationSoundId>(cachedSettings?.selectedSound ?? DEFAULT_MEDITATION_SETTINGS.selectedSound);
  const [soundMuted, setSoundMuted] = useState(false);
  const [clientRunningAnchor, setClientRunningAnchor] = useState<ClientRunningAnchor | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [saving, setSaving] = useState(false);
  const [startPending, setStartPending] = useState(false);
  const [finishSheetOpen, setFinishSheetOpen] = useState(false);
  const [leaveAction, setLeaveAction] = useState<(() => void) | null>(null);
  const [optionSheet, setOptionSheet] = useState<OptionSheet>(null);
  const [completedSession, setCompletedSession] = useState<MeditationSession | null>(null);
  const [statsRefreshKey, setStatsRefreshKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const audioStartedRef = useRef(false);
  const lastAppliedSoundRef = useRef<MeditationSoundId>('rain');
  const [loadedSettingsKey, setLoadedSettingsKey] = useState<string | null>(null);
  const leavePromptOpenRef = useRef(false);
  const leavingRef = useRef(false);
  const mountedRef = useRef(true);
  const [activeOpacity] = useState(() => new Animated.Value(resource.data ? 1 : 0));
  const [activeScale] = useState(() => new Animated.Value(resource.data ? 1 : 0.94));
  const [activeOffset] = useState(() => new Animated.Value(resource.data ? 0 : 24));

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    let active = true;
    void loadMeditationSettings(settingsStorageKey).then(settings => {
      if (!active) return;
      setDurationMinutes(settings.durationMinutes);
      setNumIntervalBells(settings.numIntervalBells);
      setSelectedSound(settings.selectedSound);
      setLoadedSettingsKey(settingsStorageKey);
    }).catch(cause => console.warn('Could not restore mobile meditation preferences:', cause));

    return () => { active = false; };
  }, [settingsStorageKey]);

  useEffect(() => {
    if (loadedSettingsKey !== settingsStorageKey) return;
    const settings = { durationMinutes, numIntervalBells, selectedSound };
    writePage(settingsStorageKey, settings);
    void AsyncStorage.setItem(settingsStorageKey, JSON.stringify(settings)).catch(cause => {
      console.warn('Could not save mobile meditation preferences:', cause);
    });
  }, [durationMinutes, loadedSettingsKey, numIntervalBells, selectedSound, settingsStorageKey]);

  const session = resource.data ?? null;
  const elapsed = session ? elapsedSeconds(session, now, clientRunningAnchor) : 0;
  const remaining = session ? Math.max(0, session.intendedLength - elapsed) : 0;
  const progress = session?.intendedLength ? Math.min(1, elapsed / session.intendedLength) : 0;
  const sessionComplete = Boolean(session && session.intendedLength > 0 && remaining === 0);
  const sessionId = session?.id;
  const selectedSoundOption = useMemo(() => soundOption(selectedSound), [selectedSound]);
  const sessionRef = useRef<MeditationSession | null>(session);
  const mutationInFlightRef = useRef(false);
  const mutationVersionRef = useRef(0);
  const syncInFlightRef = useRef<Promise<void> | null>(null);
  const autoEndingSessionRef = useRef<string | null>(null);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const clearLocalSession = useCallback((refreshStats = false) => {
    sessionRef.current = null;
    setSessionData(undefined);
    setClientRunningAnchor(null);
    setFinishSheetOpen(false);
    setLeaveAction(null);
    stopAudio();
    audioStartedRef.current = false;
    setError(null);
    if (refreshStats) {
      invalidatePages(['stats:meditation:']);
      setStatsRefreshKey(key => key + 1);
    }
  }, [setSessionData, stopAudio]);

  useEffect(() => {
    if (!session || startPending || mutationInFlightRef.current || autoEndingSessionRef.current === session.id
      || !session.expiresAt || now < new Date(session.expiresAt).getTime()) return;

    autoEndingSessionRef.current = session.id;
    mutationVersionRef.current += 1;
    mutationInFlightRef.current = true;
    void api.meditation.end(session.id).then(finished => {
      if (!mountedRef.current || sessionRef.current?.id !== finished.id) return;
      setCompletedSession(finished);
      clearLocalSession(true);
    }).catch(cause => {
      console.warn('Could not automatically end meditation:', cause);
      autoEndingSessionRef.current = null;
    }).finally(() => { mutationInFlightRef.current = false; });
  }, [clearLocalSession, now, session, startPending]);

  const syncActiveSession = useCallback(() => {
    const observedSession = sessionRef.current;
    if (!observedSession || observedSession.id.startsWith('optimistic-meditation-')
      || mutationInFlightRef.current) return Promise.resolve();
    if (syncInFlightRef.current) return syncInFlightRef.current;

    const observedVersion = mutationVersionRef.current;
    const request = api.meditation.active().then(canonicalSession => {
      if (!mountedRef.current || mutationInFlightRef.current || mutationVersionRef.current !== observedVersion
        || sessionRef.current?.id !== observedSession.id) return;

      if (!canonicalSession?.active) {
        clearLocalSession(true);
        return;
      }

      if (canonicalSession.id !== observedSession.id) {
        clearLocalSession(true);
      } else if (canonicalSession.running !== observedSession.running) {
        if (canonicalSession.running) resumeAudio();
        else {
          pauseAudio();
          setLeaveAction(null);
        }
      }
      if (canonicalSession.id !== observedSession.id || canonicalSession.running !== observedSession.running
        || canonicalSession.lastUnpauseTime !== observedSession.lastUnpauseTime
        || canonicalSession.totalSessionTime !== observedSession.totalSessionTime) setClientRunningAnchor(null);
      sessionRef.current = canonicalSession;
      setSessionData(canonicalSession);
    }).catch(cause => {
      console.warn('Could not sync active meditation session:', cause);
    }).finally(() => {
      syncInFlightRef.current = null;
    });
    syncInFlightRef.current = request;
    return request;
  }, [clearLocalSession, pauseAudio, resumeAudio, setSessionData]);

  useFocusEffect(useCallback(() => {
    const interval = setInterval(() => {
      if (AppState.currentState === 'active') void syncActiveSession();
    }, SESSION_SYNC_INTERVAL_MS);
    const appStateSubscription = AppState.addEventListener('change', state => {
      if (state === 'active') void syncActiveSession();
    });
    return () => {
      clearInterval(interval);
      appStateSubscription.remove();
    };
  }, [syncActiveSession]));

  useEffect(() => {
    if (!sessionId) return;
    // Restored sessions and server reconciliation should already be fully visible.
    if (!sessionId.startsWith('optimistic-meditation-')) {
      activeOpacity.setValue(1);
      activeScale.setValue(1);
      activeOffset.setValue(0);
      return;
    }
    activeOpacity.setValue(0);
    activeScale.setValue(0.94);
    activeOffset.setValue(24);
    const animation = Animated.parallel([
      Animated.timing(activeOpacity, { toValue: 1, duration: 360, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.spring(activeScale, { toValue: 1, damping: 16, stiffness: 180, mass: 0.8, useNativeDriver: true }),
      Animated.timing(activeOffset, { toValue: 0, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [activeOffset, activeOpacity, activeScale, sessionId]);

  useEffect(() => {
    if (!session) {
      if (audioStartedRef.current) stopAudio();
      audioStartedRef.current = false;
      return;
    }
    if (!audioStartedRef.current) {
      setMuted(soundMuted);
      startAudio(selectedSound, remaining, session.intendedLength, session.numIntervalBells, session.running);
      lastAppliedSoundRef.current = selectedSound;
      audioStartedRef.current = true;
    }
  }, [remaining, session, selectedSound, setMuted, soundMuted, startAudio, stopAudio]);

  useEffect(() => {
    if (!session || !audioStartedRef.current || lastAppliedSoundRef.current === selectedSound) return;
    changeSound(selectedSound);
    lastAppliedSoundRef.current = selectedSound;
  }, [changeSound, selectedSound, session]);

  function chooseSound(sound: MeditationSoundId) {
    setSelectedSound(sound);
    if (session && !soundMuted) {
      changeSound(sound);
      lastAppliedSoundRef.current = sound;
      audioStartedRef.current = true;
    } else if (!session) {
      previewSound(sound);
    }
  }

  async function start() {
    if (session || startPending) return;

    const startedAt = Date.now();
    const intendedLength = durationMinutes * 60;
    const optimisticSession = createOptimisticSession(startedAt, moodBefore, numIntervalBells, intendedLength);
    setStartPending(true);
    setSaving(true);
    mutationVersionRef.current += 1;
    mutationInFlightRef.current = true;
    setError(null);
    setCompletedSession(null);
    setRecordedDuration('elapsed');
    setClientRunningAnchor({ sessionId: optimisticSession.id, startedAt });
    setSessionData(optimisticSession);
    setMuted(soundMuted);
    startAudio(selectedSound, intendedLength, intendedLength, numIntervalBells);
    lastAppliedSoundRef.current = selectedSound;
    audioStartedRef.current = true;
    try {
      const started = await api.meditation.start(moodBefore, intendedLength, numIntervalBells);
      if (!mountedRef.current) {
        void api.meditation.end(started.id).catch(cause => console.error('Could not close a meditation started while leaving the app:', cause));
        return;
      }

      setClientRunningAnchor({ sessionId: started.id, startedAt });
      setSessionData(started);
    } catch (cause) {
      if (!mountedRef.current) return;
      const canonicalSession = await api.meditation.active().catch(refreshError => {
        console.warn('Could not restore the active meditation session after start failed:', refreshError);
        return undefined;
      });
      if (canonicalSession) {
        setSessionData(canonicalSession);
        setClientRunningAnchor(null);
      } else {
        clearLocalSession();
      }
      setError(reportError('Could not start meditation', cause));
    } finally {
      mutationInFlightRef.current = false;
      if (mountedRef.current) {
        setStartPending(false);
        setSaving(false);
      }
    }
  }

  async function togglePause() {
    if (!session) return;
    setSaving(true);
    mutationVersionRef.current += 1;
    mutationInFlightRef.current = true;
    setError(null);
    try {
      const updated = session.running ? await api.meditation.pause(session.id) : await api.meditation.resume(session.id);
      if (!updated.active) {
        setCompletedSession(updated);
        clearLocalSession(true);
        return;
      }
      setSessionData(updated);
      if (updated.running) {
        const resumedAt = Date.now();
        setClientRunningAnchor({ sessionId: updated.id, startedAt: resumedAt });
        resumeAudio();
      } else {
        setClientRunningAnchor(null);
        pauseAudio();
      }
    } catch (cause) {
      setError(reportError('Could not update meditation', cause));
      mutationInFlightRef.current = false;
      void syncActiveSession();
    } finally {
      mutationInFlightRef.current = false;
      setSaving(false);
    }
  }

  function toggleSound() {
    if (soundMuted) {
      setMuted(false);
      setSoundMuted(false);
    } else {
      // Muting the ambient and interval buses leaves the completion bell audible.
      setMuted(true);
      setSoundMuted(true);
    }
  }

  async function finish() {
    if (!session) return;
    setSaving(true);
    mutationVersionRef.current += 1;
    mutationInFlightRef.current = true;
    setError(null);
    try {
      const finished = await api.meditation.end(session.id, moodAfter,
        recordedDuration === 'intended' && elapsed >= session.intendedLength);
      setCompletedSession(finished);
      clearLocalSession(true);
    } catch (cause) {
      setError(reportError('Could not finish meditation', cause));
      mutationInFlightRef.current = false;
      void syncActiveSession();
    } finally {
      mutationInFlightRef.current = false;
      setSaving(false);
    }
  }

  async function discard() {
    if (!session) return;
    setSaving(true);
    mutationVersionRef.current += 1;
    mutationInFlightRef.current = true;
    setError(null);
    try {
      await api.meditation.discard(session.id);
      clearLocalSession();
    } catch (cause) {
      setError(reportError('Could not dismiss meditation', cause));
      mutationInFlightRef.current = false;
      void syncActiveSession();
    } finally {
      mutationInFlightRef.current = false;
      setSaving(false);
    }
  }

  useEffect(() => {
    // A paused session can be left: it waits on the server and is restored on return.
    if (!session?.running || startPending) return;

    const unsubscribe = navigation.addListener('beforeRemove', event => {
      if (leavingRef.current || !sessionRef.current?.running) return;
      event.preventDefault();
      if (leavePromptOpenRef.current || leaveAction) return;

      leavePromptOpenRef.current = true;
      async function endAndLeave(sessionId: string) {
        setLeaveAction(null);
        leavingRef.current = true;
        setSaving(true);
        mutationVersionRef.current += 1;
        mutationInFlightRef.current = true;
        setError(null);
        try {
          const activeSession = await api.meditation.active();
          if (activeSession?.running && activeSession.id === sessionId) {
            await api.meditation.end(activeSession.id);
          }
          clearLocalSession(true);
          navigation.dispatch(event.data.action);
        } catch (cause) {
          try {
            const activeSession = await api.meditation.active();
            if (!activeSession) {
              clearLocalSession(true);
              navigation.dispatch(event.data.action);
              return;
            }
          } catch (refreshError) {
            console.warn('Could not recheck the meditation session after ending failed:', refreshError);
          }
          leavingRef.current = false;
          setError(reportError('Could not end meditation while leaving', cause));
        } finally {
          mutationInFlightRef.current = false;
          setSaving(false);
        }
      }

      void syncActiveSession().then(() => {
        leavePromptOpenRef.current = false;
        if (!mountedRef.current) return;
        const activeSession = sessionRef.current;
        if (activeSession?.running) {
          setLeaveAction(() => () => void endAndLeave(activeSession.id));
        } else {
          navigation.dispatch(event.data.action);
        }
      });
    });

    return unsubscribe;
  }, [clearLocalSession, leaveAction, navigation, session, startPending, syncActiveSession]);

  return (
    <Screen back contentStyle={styles.screenContent} refreshing={resource.refreshing} onRefresh={() => void resource.reload()}>
      {playerElement}
      {leaveAction && session?.running && (
        <AppPopup
          visible
          kind="confirm"
          title="End meditation and leave?"
          message="Your meditation session is still active. Leaving will end and save the session."
          dismissOnBackdrop={false}
          onClose={() => setLeaveAction(null)}
          footer={(
            <PopupActions
              cancelLabel="Keep meditating"
              confirmLabel="End session and leave"
              onCancel={() => setLeaveAction(null)}
              onConfirm={leaveAction}
            />
          )}
        />
      )}
      {resource.loading && <SkeletonPulse label="Restoring your session"><SkeletonBlock width="100%" height={320} radius={20} /></SkeletonPulse>}
      {resource.error && resource.data === null && <ErrorView message={resource.error} retry={() => void resource.reload()} />}
      {error && <AppText color="danger" style={styles.error}>{error}</AppText>}

      {!resource.loading && !session && (
        <Card style={styles.setup}>
          <View style={styles.setupIntro}>
            <View style={[styles.leaf, { backgroundColor: colors.accentSoft }]}>
              <Ionicons name="leaf" size={34} color={colors.accent} />
            </View>
            <AppText color="muted" style={styles.setupIntroCopy}>Choose a length, check in with yourself, and make some quiet space. Sessions end after one hour.</AppText>
          </View>
          <View style={styles.optionList}>
            <SessionOptionRow
              icon="happy-outline"
              label="Mood before"
              value={`${moodBefore} · ${moodLabel(moodBefore)}`}
              onPress={() => setOptionSheet('mood')}
            />
            <SessionOptionRow
              icon="time-outline"
              label="Session length"
              value={`${durationMinutes} min`}
              onPress={() => setOptionSheet('duration')}
            />
            <SessionOptionRow
              icon="notifications-outline"
              label="Interval bells"
              value={numIntervalBells === 0 ? 'No bells' : `${numIntervalBells} bells`}
              onPress={() => setOptionSheet('bells')}
            />
            <SessionOptionRow
              icon={SOUND_ICONS[selectedSound]}
              label="Soundscape"
              value={selectedSoundOption.label}
              onPress={() => setOptionSheet('sound')}
            />
          </View>
          <AppButton label="Begin meditation" icon="play" loading={saving} onPress={() => void start()} />
          {completedSession && (
            <View style={[styles.completed, { backgroundColor: `${colors.success}18`, borderColor: `${colors.success}55` }]}>
              <Ionicons name="checkmark-circle" size={22} color={colors.success} />
              <View style={styles.grow}>
                <AppText variant="label" color="success">Meditation saved</AppText>
                <AppText variant="caption" color="muted">You spent {clock(durationInSeconds(completedSession.totalSessionTime))} in stillness.</AppText>
              </View>
              <SilentPressable accessibilityRole="button" accessibilityLabel="Dismiss saved meditation" onPress={() => setCompletedSession(null)} hitSlop={10}>
                <Ionicons name="close" size={19} color={colors.textMuted} />
              </SilentPressable>
            </View>
          )}
        </Card>
      )}

      {session && (
        <Animated.View style={[styles.activeAnimation, { opacity: activeOpacity, transform: [{ translateY: activeOffset }, { scale: activeScale }] }]}>
          <Card style={styles.active}>
            <View style={[styles.timerRing, { borderColor: colors.accentSoft }]}>
              <Ionicons name="leaf" size={28} color={colors.accent} />
              <AppText variant="display" style={styles.timer}>{clock(remaining)}</AppText>
              <AppText variant="caption" color="muted">{sessionComplete ? 'TIME IS UP' : session.running ? 'REMAINING' : 'PAUSED'}</AppText>
            </View>
            <View style={[styles.track, { backgroundColor: colors.accentSoft }]}><View style={[styles.fill, { width: `${progress * 100}%`, backgroundColor: colors.accent }]} /></View>
            <View style={styles.activeIntro}>
              <AppText variant="title" style={styles.center}>{sessionComplete ? 'Beautifully done.' : session.running ? 'Be here.' : 'Paused.'}</AppText>
              <AppText color="muted" style={styles.center}>{sessionComplete ? 'Take a moment before you close the session.' : `${session.numIntervalBells} interval bell${session.numIntervalBells === 1 ? '' : 's'} · ${Math.round(session.intendedLength / 60)} minutes`}</AppText>
            </View>
            <View style={styles.activeSoundControls}>
              <SessionOptionRow
                icon={SOUND_ICONS[selectedSound]}
                label="Soundscape"
                value={selectedSoundOption.label}
                active={!soundMuted}
                onPress={() => setOptionSheet('sound')}
              />
              <AppButton compact variant="secondary" label={soundMuted ? 'Turn sound on' : 'Mute sound'} icon={soundMuted ? 'volume-mute-outline' : 'volume-high-outline'} onPress={toggleSound} />
            </View>
            <View style={styles.actions}>
              {!sessionComplete && <AppButton style={styles.action} variant="secondary" label={session.running ? 'Pause' : 'Resume'} icon={session.running ? 'pause' : 'play'} loading={saving} onPress={() => void togglePause()} />}
              <AppButton style={styles.action} variant={sessionComplete ? 'primary' : 'ghost'} label={sessionComplete ? 'Finish session' : 'End early'} icon={sessionComplete ? 'checkmark-circle-outline' : 'stop-circle-outline'} loading={saving} onPress={() => { setRecordedDuration(sessionComplete ? 'intended' : 'elapsed'); setFinishSheetOpen(true); }} />
            </View>
          </Card>
        </Animated.View>
      )}

      {!session && <MeditationStats compact refreshKey={statsRefreshKey} onViewCalendar={() => router.push('/meditation-calendar')} />}

      <ModalSheet visible={optionSheet === 'mood'} onClose={() => setOptionSheet(null)} title="Mood before meditation">
        <View style={styles.sheetValue}><AppText variant="display">{moodBefore}</AppText><AppText color="muted">{moodLabel(moodBefore)}</AppText></View>
        <AppSlider label="Mood before meditation" value={moodBefore} minimumValue={MIN_MOOD} maximumValue={MAX_MOOD} minimumLabel="Very low" maximumLabel="Very good" onValueChange={setMoodBefore} />
      </ModalSheet>

      <ModalSheet visible={optionSheet === 'duration'} onClose={() => setOptionSheet(null)} title="Session length">
        <DurationPicker value={durationMinutes} onChange={setDurationMinutes} />
      </ModalSheet>

      <ModalSheet visible={optionSheet === 'bells'} onClose={() => setOptionSheet(null)} title="Interval bells">
        <View style={styles.sheetValue}><AppText variant="display">{numIntervalBells}</AppText><AppText color="muted">{numIntervalBells === 1 ? 'bell' : 'bells'}</AppText></View>
        <AppSlider label="Interval bells" value={numIntervalBells} minimumValue={0} maximumValue={10} minimumLabel="No bells" maximumLabel="10 bells" onValueChange={setNumIntervalBells} />
      </ModalSheet>

      <ModalSheet visible={optionSheet === 'sound'} onClose={() => setOptionSheet(null)} title="Soundscape">
        <SoundChoices selected={selectedSound} onChange={chooseSound} compact />
      </ModalSheet>

      <ModalSheet
        visible={finishSheetOpen}
        onClose={() => !saving && setFinishSheetOpen(false)}
        title="How do you feel now?"
        footer={(
          <View style={styles.finishActions}>
            <AppButton label="Save session" icon="checkmark-circle-outline" loading={saving} onPress={() => void finish()} />
            <AppButton label="Dismiss session" icon="trash-outline" variant="danger" loading={saving} onPress={() => void discard()} />
          </View>
        )}>
        <AppText color="muted">Save a quick check-in with this meditation session.</AppText>
        {session && session.intendedLength > 0 && elapsed >= session.intendedLength && (
          <View style={styles.durationChoiceSection}>
            <AppText variant="label">Duration to record</AppText>
            <View style={styles.durationChoiceRow}>
              {([
                { value: 'elapsed', label: `Elapsed · ${clock(elapsed)}` },
                { value: 'intended', label: `Planned · ${clock(session.intendedLength)}` },
              ] as const).map(option => {
                const selected = recordedDuration === option.value;
                return (
                  <SilentPressable
                    key={option.value}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    onPress={() => setRecordedDuration(option.value)}
                    style={({ pressed }) => [
                      styles.durationChoice,
                      { backgroundColor: selected ? colors.accentSoft : colors.background, borderColor: selected ? colors.accent : colors.border },
                      pressed && styles.pressed,
                    ]}
                  >
                    <AppText variant="label" color={selected ? 'accent' : 'muted'}>{option.label}</AppText>
                  </SilentPressable>
                );
              })}
            </View>
          </View>
        )}
        <View style={styles.sectionHeading}><AppText variant="label">Mood after meditation</AppText><AppText variant="label" color="muted">{moodAfter} · {moodLabel(moodAfter)}</AppText></View>
        <AppSlider label="Mood after meditation" value={moodAfter} minimumValue={MIN_MOOD} maximumValue={MAX_MOOD} minimumLabel="Very low" maximumLabel="Very good" onValueChange={setMoodAfter} />
      </ModalSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screenContent: { paddingTop: 0 },
  setup: { gap: 16, paddingTop: 12 },
  setupIntro: { alignItems: 'center', gap: 10 },
  setupIntroCopy: { textAlign: 'center' },
  leaf: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center' },
  optionList: { gap: 9 },
  optionRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 11, borderRadius: 15, borderWidth: 1 },
  optionIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  optionLabel: { flex: 1 },
  optionValue: { maxWidth: '44%', textAlign: 'right' },
  completed: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 15, padding: 12 },
  center: { textAlign: 'center' },
  sectionHeading: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 },
  sheetValue: { alignItems: 'center', gap: 3 },
  durationWheel: { height: DURATION_ITEM_HEIGHT * DURATION_VISIBLE_ITEMS, borderRadius: 16, overflow: 'hidden' },
  durationOptions: { paddingVertical: DURATION_ITEM_HEIGHT * DURATION_CENTER_INDEX },
  durationOption: { height: DURATION_ITEM_HEIGHT, marginHorizontal: 8, borderRadius: 11, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  soundGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  soundChoice: { width: '100%', minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 15, borderWidth: 1 },
  soundChoiceCompact: { width: '48%', minHeight: 48, padding: 8, gap: 7 },
  soundIcon: { width: 34, height: 34, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1 },
  activeAnimation: { width: '100%' },
  active: { alignItems: 'stretch', gap: 18 },
  timerRing: { width: 236, height: 236, borderRadius: 118, borderWidth: 14, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', gap: 5 },
  timer: { fontVariant: ['tabular-nums'] },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  activeIntro: { gap: 7 },
  activeSoundControls: { gap: 10 },
  actions: { flexDirection: 'row', gap: 10 },
  action: { flex: 1 },
  finishActions: { gap: 10 },
  durationChoiceSection: { gap: 8, marginTop: 18 },
  durationChoiceRow: { flexDirection: 'row', gap: 8 },
  durationChoice: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12 },
  error: { marginHorizontal: 2 },
  pressed: { opacity: 0.76, transform: [{ scale: 0.985 }] },
});
