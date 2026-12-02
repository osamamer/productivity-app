import { CompactPopover } from '../CompactPopover';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
    Alert, Box, Button, CircularProgress,
    DialogActions, DialogContent, DialogTitle, MenuItem,
    Slider, Skeleton, Stack, TextField, ToggleButton, ToggleButtonGroup,
    Typography,
} from '@mui/material';
import SelfImprovementIcon from '@mui/icons-material/SelfImprovement';
import MusicNoteIcon from '@mui/icons-material/MusicNote';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import PauseIcon from '@mui/icons-material/Pause';
import StopIcon from '@mui/icons-material/Stop';
import VolumeOffIcon from '@mui/icons-material/VolumeOff';
import VolumeUpIcon from '@mui/icons-material/VolumeUp';
import { meditationService } from '../../services/api/meditationService.ts';
import { userService } from '../../services/api/userService.ts';
import { useUser } from '../../hooks/useUser';
import {
    playMeditationCompletionGong,
    playMeditationIntervalBell,
    prepareAudioFeedback,
    prepareMeditationAudio,
} from '../../services/audioFeedback.ts';
import { MeditationSession } from '../../types/MeditationSession.ts';
import {
    MEDITATION_SOUND_OPTIONS,
    MeditationSoundId,
    meditationSoundscape,
} from './meditationSounds.ts';
import { MeditationNavigationGuard } from './MeditationNavigationGuard.tsx';
import { TIMER_DIGITS_SX } from './timerDigits';
import { getRuntimeUserPreferences, subscribeToUserPreferences, updateRuntimeUserPreferences } from '../../services/userPreferenceStore';

const MIN_MEDITATION_MINUTES = 1;
const MAX_MEDITATION_MINUTES = 60;
const MAX_SESSION_SECONDS = MAX_MEDITATION_MINUTES * 60;
const MIN_MOOD = 1;
const MAX_MOOD = 10;
interface MeditationSettings {
    durationMinutes: number;
    numIntervalBells: number;
    selectedSound: MeditationSoundId;
}

const DEFAULT_MEDITATION_SETTINGS: MeditationSettings = {
    durationMinutes: 10,
    numIntervalBells: 2,
    selectedSound: 'rain',
};

function isMeditationSound(value: unknown): value is MeditationSoundId {
    return typeof value === 'string' && MEDITATION_SOUND_OPTIONS.some(option => option.id === value);
}

function isValidIntervalBellCount(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 10;
}

function isValidMeditationDuration(value: unknown): value is number {
    return typeof value === 'number'
        && Number.isInteger(value)
        && value >= MIN_MEDITATION_MINUTES
        && value <= MAX_MEDITATION_MINUTES;
}

function readMeditationSettings(): MeditationSettings {
    const preferences = getRuntimeUserPreferences();
    return {
        durationMinutes: isValidMeditationDuration(preferences.meditationDurationMinutes)
            ? preferences.meditationDurationMinutes
            : DEFAULT_MEDITATION_SETTINGS.durationMinutes,
        numIntervalBells: isValidIntervalBellCount(preferences.meditationIntervalBells)
            ? preferences.meditationIntervalBells
            : DEFAULT_MEDITATION_SETTINGS.numIntervalBells,
        selectedSound: isMeditationSound(preferences.meditationSound)
            ? preferences.meditationSound
            : DEFAULT_MEDITATION_SETTINGS.selectedSound,
    };
}

function saveMeditationPreference(
    userId: string | undefined,
    preference: Partial<Pick<ReturnType<typeof getRuntimeUserPreferences>,
        'meditationDurationMinutes' | 'meditationIntervalBells' | 'meditationSound'>>,
): void {
    updateRuntimeUserPreferences(preference);
    if (!userId) return;
    void userService.updatePreferences(preference)
        .catch(error => console.error('Could not save meditation preferences:', error));
}

function parseDate(value: string | null): number | null {
    if (!value) return null;
    const timestamp = new Date(value).getTime();
    return Number.isNaN(timestamp) ? null : timestamp;
}

function durationInSeconds(value: MeditationSession['totalSessionTime']): number {
    if (typeof value === 'number') return Math.max(0, Math.floor(value));
    if (Array.isArray(value)) return Math.max(0, Math.floor(value[0] + value[1] / 1_000_000_000));
    if (typeof value !== 'string') return 0;

    const isoDuration = value.match(/^PT(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
    if (!isoDuration) return 0;
    return Math.max(
        0,
        Math.floor(
            Number(isoDuration[1] || 0) * 3600 +
            Number(isoDuration[2] || 0) * 60 +
            Number(isoDuration[3] || 0),
        ),
    );
}

interface ClientRunningAnchor {
    sessionId: string;
    startedAt: number;
}

function elapsedSeconds(
    session: MeditationSession,
    now = Date.now(),
    clientRunningAnchor: ClientRunningAnchor | null = null,
): number {
    const persistedSeconds = durationInSeconds(session.totalSessionTime);
    if (!session.running) return persistedSeconds;
    if (clientRunningAnchor?.sessionId === session.id) {
        return persistedSeconds + Math.max(0, Math.floor((now - clientRunningAnchor.startedAt) / 1000));
    }

    const lastUnpause = parseDate(session.lastUnpauseTime);
    if (lastUnpause === null) return persistedSeconds;
    return persistedSeconds + Math.max(0, Math.floor((now - lastUnpause) / 1000));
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
        expiresAt: new Date(startedAt + MAX_SESSION_SECONDS * 1000).toISOString(),
        lastUnpauseTime: timestamp,
        lastPauseTime: null,
        endTime: null,
        moodBefore,
        moodAfter: 0,
        numIntervalBells,
        intendedLength,
    };
}

function formatTime(totalSeconds: number): string {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    if (hours > 0) return `${hours}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

function moodLabel(mood: number): string {
    if (mood <= 2) return 'Very low';
    if (mood <= 4) return 'Low';
    if (mood <= 6) return 'Okay';
    if (mood <= 8) return 'Good';
    return 'Very good';
}

interface MeditationTimerProps {
    onSessionCompleted: () => void;
}

export function MeditationTimer({ onSessionCompleted }: MeditationTimerProps) {
    const { user } = useUser();
    const settingsStorageKey = user?.id ?? 'anonymous';
    const [session, setSession] = useState<MeditationSession | null>(() => meditationService.getCachedActiveSession() ?? null);
    const [elapsed, setElapsed] = useState(() => {
        const cached = meditationService.getCachedActiveSession();
        return cached ? elapsedSeconds(cached) : 0;
    });
    const [moodBefore, setMoodBefore] = useState(5);
    const [moodAfter, setMoodAfter] = useState(5);
    const [recordedDuration, setRecordedDuration] = useState<'elapsed' | 'intended'>('elapsed');
    const [durationMinutes, setDurationMinutes] = useState(DEFAULT_MEDITATION_SETTINGS.durationMinutes);
    const [numIntervalBells, setNumIntervalBells] = useState(DEFAULT_MEDITATION_SETTINGS.numIntervalBells);
    const [selectedSound, setSelectedSound] = useState<MeditationSoundId>(DEFAULT_MEDITATION_SETTINGS.selectedSound);
    const [soundMuted, setSoundMuted] = useState(false);
    const [isLoading, setIsLoading] = useState(() => meditationService.getCachedActiveSession() === undefined);
    const [actionLoading, setActionLoading] = useState(false);
    const [startPending, setStartPending] = useState(false);
    const [finishDialogOpen, setFinishDialogOpen] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [completedSession, setCompletedSession] = useState<MeditationSession | null>(null);
    const [settingsLoadFailedKey, setSettingsLoadFailedKey] = useState<string | null>(null);
    const bellSessionRef = useRef<string | null>(null);
    const lastBellRef = useRef(0);
    const completionGongSessionRef = useRef<string | null>(null);
    const soundStartedByUserRef = useRef(false);
    const mountedRef = useRef(true);
    const [clientRunningAnchor, setClientRunningAnchor] = useState<ClientRunningAnchor | null>(null);
    const [loadedSettingsKey, setLoadedSettingsKey] = useState<string | null>(null);
    const sessionRef = useRef<MeditationSession | null>(session);
    const sessionActionInFlightRef = useRef(false);
    const sessionMutationVersionRef = useRef(0);
    const autoEndingSessionRef = useRef<string | null>(null);
    sessionRef.current = session;

    useEffect(() => {
        let cancelled = false;
        setLoadedSettingsKey(null);
        setSettingsLoadFailedKey(null);
        setDurationMinutes(DEFAULT_MEDITATION_SETTINGS.durationMinutes);
        setNumIntervalBells(DEFAULT_MEDITATION_SETTINGS.numIntervalBells);
        setSelectedSound(DEFAULT_MEDITATION_SETTINGS.selectedSound);
        void userService.getPreferences().then(() => {
            if (cancelled) return;
            const stored = readMeditationSettings();
            setDurationMinutes(stored.durationMinutes);
            setNumIntervalBells(stored.numIntervalBells);
            setSelectedSound(stored.selectedSound);
            setLoadedSettingsKey(settingsStorageKey);
        }).catch(loadError => {
            console.error('Could not load meditation preferences:', loadError);
            if (!cancelled) setSettingsLoadFailedKey(settingsStorageKey);
        });
        return () => { cancelled = true; };
    }, [settingsStorageKey, user?.id]);

    useEffect(() => subscribeToUserPreferences(() => {
        const stored = readMeditationSettings();
        setDurationMinutes(stored.durationMinutes);
        setNumIntervalBells(stored.numIntervalBells);
        setSelectedSound(stored.selectedSound);
    }), [user?.id]);

    useEffect(() => {
        mountedRef.current = true;
        return () => {
            mountedRef.current = false;
            meditationSoundscape.stop();
        };
    }, []);

    useEffect(() => {
        meditationSoundscape.prepare(selectedSound);
    }, [selectedSound]);

    useEffect(() => {
        let mounted = true;
        meditationService.getActiveSession(true)
            .then(activeSession => {
                if (mounted) {
                    setSession(activeSession);
                    if (activeSession) setElapsed(elapsedSeconds(activeSession));
                }
            })
            .catch(() => {
                if (mounted) setError('Could not restore your meditation session.');
            })
            .finally(() => {
                if (mounted) setIsLoading(false);
            });

        return () => {
            mounted = false;
        };
    }, []);

    useEffect(() => {
        if (startPending) return;

        let mounted = true;
        let requestInFlight = false;
        const syncWithBackend = async () => {
            const currentSession = sessionRef.current;
            if (!mounted || !currentSession || document.visibilityState !== 'visible' || requestInFlight || sessionActionInFlightRef.current) return;
            const observedSessionId = currentSession.id;
            const observedMutationVersion = sessionMutationVersionRef.current;
            requestInFlight = true;
            try {
                const canonicalSession = await meditationService.getActiveSession(true);
                if (
                    !mounted
                    || sessionActionInFlightRef.current
                    || sessionMutationVersionRef.current !== observedMutationVersion
                    || sessionRef.current?.id !== observedSessionId
                ) return;

                if (!canonicalSession) {
                    const endedSession = await meditationService.getSession(observedSessionId).catch(error => {
                        console.warn('Could not load completed meditation session:', error);
                        return null;
                    });
                    if (!mounted || sessionRef.current?.id !== observedSessionId) return;
                    if (endedSession && !endedSession.active) setCompletedSession(endedSession);
                    setSession(null);
                    setClientRunningAnchor(null);
                    setFinishDialogOpen(false);
                    meditationSoundscape.stop();
                    soundStartedByUserRef.current = false;
                    onSessionCompleted();
                    return;
                }

                const currentSession = sessionRef.current;
                const sessionChanged = !currentSession
                    || currentSession.id !== canonicalSession.id
                    || currentSession.running !== canonicalSession.running
                    || currentSession.lastUnpauseTime !== canonicalSession.lastUnpauseTime
                    || currentSession.totalSessionTime !== canonicalSession.totalSessionTime;
                if (sessionChanged) setClientRunningAnchor(null);
                setSession(canonicalSession);
                setElapsed(elapsedSeconds(canonicalSession));
            } catch (syncError) {
                console.warn('Could not sync active meditation session:', syncError);
            } finally {
                requestInFlight = false;
            }
        };

        const handleVisibilityChange = () => {
            if (document.visibilityState === 'visible') void syncWithBackend();
        };
        const intervalId = window.setInterval(() => void syncWithBackend(), 15_000);
        window.addEventListener('focus', syncWithBackend);
        document.addEventListener('visibilitychange', handleVisibilityChange);

        return () => {
            mounted = false;
            window.clearInterval(intervalId);
            window.removeEventListener('focus', syncWithBackend);
            document.removeEventListener('visibilitychange', handleVisibilityChange);
        };
    }, [onSessionCompleted, session?.id, startPending]);

    useEffect(() => {
        if (!session) {
            setElapsed(0);
            return;
        }

        const updateElapsed = () => setElapsed(elapsedSeconds(session, Date.now(), clientRunningAnchor));
        updateElapsed();
        if (!session.running) return;

        const interval = window.setInterval(updateElapsed, 1000);
        return () => window.clearInterval(interval);
    }, [clientRunningAnchor, session]);

    useEffect(() => {
        if (!session || startPending || sessionActionInFlightRef.current || autoEndingSessionRef.current === session.id) return;
        const expiresAt = parseDate(session.expiresAt);
        if (expiresAt === null || Date.now() < expiresAt) return;

        autoEndingSessionRef.current = session.id;
        sessionMutationVersionRef.current += 1;
        sessionActionInFlightRef.current = true;
        void meditationService.endSession(session.id).then(finished => {
            if (!mountedRef.current || sessionRef.current?.id !== finished.id) return;
            setCompletedSession(finished);
            setSession(null);
            setClientRunningAnchor(null);
            setFinishDialogOpen(false);
            meditationSoundscape.stop();
            soundStartedByUserRef.current = false;
            onSessionCompleted();
        }).catch(error => {
            console.error('Could not automatically end meditation:', error);
            autoEndingSessionRef.current = null;
        }).finally(() => { sessionActionInFlightRef.current = false; });
    }, [elapsed, onSessionCompleted, session, startPending]);

    useEffect(() => {
        if (!session || !session.intendedLength || !session.numIntervalBells) {
            bellSessionRef.current = null;
            lastBellRef.current = 0;
            return;
        }

        const secondsPerBell = session.intendedLength / (session.numIntervalBells + 1);
        const currentBell = Math.min(session.numIntervalBells, Math.floor(elapsed / secondsPerBell));
        if (bellSessionRef.current !== session.id) {
            bellSessionRef.current = session.id;
            lastBellRef.current = currentBell;
            return;
        }

        if (!session.running || currentBell <= lastBellRef.current) return;
        lastBellRef.current = currentBell;
        if (soundMuted) return;
        playMeditationIntervalBell();
    }, [elapsed, session, soundMuted]);

    useEffect(() => {
        if (!session) {
            soundStartedByUserRef.current = false;
            return;
        }
        // A session restored while paused stays silent until it is resumed.
        if (session.running && !soundMuted && !soundStartedByUserRef.current) {
            void meditationSoundscape.start(selectedSound);
        }
    }, [selectedSound, session, soundMuted]);

    const remaining = session?.intendedLength
        ? Math.max(0, session.intendedLength - elapsed)
        : null;
    const progress = session?.intendedLength
        ? Math.min(100, (elapsed / session.intendedLength) * 100)
        : 0;
    const sessionComplete = remaining === 0 && (session?.intendedLength ?? 0) > 0;

    useEffect(() => {
        if (!session) {
            completionGongSessionRef.current = null;
            return;
        }
        if (!sessionComplete || completionGongSessionRef.current === session.id) return;

        completionGongSessionRef.current = session.id;
        meditationSoundscape.stop();
        playMeditationCompletionGong();
    }, [session, sessionComplete]);

    const bellDescription = useMemo(() => {
        if (numIntervalBells === 0) return 'No interval bells';
        return `${numIntervalBells} interval bell${numIntervalBells === 1 ? '' : 's'} during the session`;
    }, [numIntervalBells]);

    const handleSoundChange = (sound: MeditationSoundId) => {
        setSelectedSound(sound);
        if (sound !== selectedSound) saveMeditationPreference(user?.id, { meditationSound: sound });
        if (session) {
            if (soundMuted) setSoundMuted(false);
            soundStartedByUserRef.current = true;
            void meditationSoundscape.start(sound);
        } else if (!session) {
            void meditationSoundscape.preview(sound);
        }
    };

    const toggleSound = () => {
        if (soundMuted) {
            setSoundMuted(false);
            soundStartedByUserRef.current = true;
            void meditationSoundscape.start(selectedSound);
        } else {
            setSoundMuted(true);
            meditationSoundscape.stop();
        }
    };

    const startSession = async () => {
        if (session || startPending) return;

        const startedAt = Date.now();
        const intendedLength = durationMinutes * 60;
        const optimisticSession = createOptimisticSession(
            startedAt,
            moodBefore,
            numIntervalBells,
            intendedLength,
        );
        const optimisticAnchor = { sessionId: optimisticSession.id, startedAt };

        setStartPending(true);
        setActionLoading(true);
        sessionMutationVersionRef.current += 1;
        sessionActionInFlightRef.current = true;
        setError(null);
        setCompletedSession(null);
        setRecordedDuration('elapsed');
        setSession(optimisticSession);
        setClientRunningAnchor(optimisticAnchor);
        setElapsed(0);
        if (!soundMuted) {
            soundStartedByUserRef.current = true;
            void meditationSoundscape.start(selectedSound);
        }
        prepareAudioFeedback();
        prepareMeditationAudio();
        try {
            const started = await meditationService.startSession({
                mood: moodBefore,
                numIntervalBells,
                intendedLength,
            });
            if (!mountedRef.current) {
                meditationService.endSessionOnUnload(started.id);
                return;
            }

            setSession(started);
            const reconciledAnchor = { sessionId: started.id, startedAt };
            setClientRunningAnchor(reconciledAnchor);
            setElapsed(elapsedSeconds(started, Date.now(), reconciledAnchor));
        } catch (startError) {
            if (!mountedRef.current) return;
            const canonicalSession = await meditationService.getActiveSession().catch(refreshError => {
                console.warn('Could not restore the active meditation session after start failed:', refreshError);
                return null;
            });
            if (canonicalSession) {
                setSession(canonicalSession);
                setClientRunningAnchor(null);
                setElapsed(elapsedSeconds(canonicalSession));
            } else {
                setSession(null);
                setClientRunningAnchor(null);
                setElapsed(0);
                meditationSoundscape.stop();
                soundStartedByUserRef.current = false;
            }
            setError(startError instanceof Error ? startError.message : 'Could not start meditation.');
        } finally {
            sessionActionInFlightRef.current = false;
            if (mountedRef.current) {
                setStartPending(false);
                setActionLoading(false);
            }
        }
    };

    const togglePause = async () => {
        if (!session) return;
        setActionLoading(true);
        sessionMutationVersionRef.current += 1;
        sessionActionInFlightRef.current = true;
        setError(null);
        try {
            const updated = session.running
                ? await meditationService.pauseSession(session.id)
                : await meditationService.unpauseSession(session.id);
            if (!updated.active) {
                setCompletedSession(updated);
                setSession(null);
                setClientRunningAnchor(null);
                meditationSoundscape.stop();
                onSessionCompleted();
                return;
            }
            setSession(updated);
            const updatedAt = Date.now();
            const nextAnchor = updated.running ? { sessionId: updated.id, startedAt: updatedAt } : null;
            setClientRunningAnchor(nextAnchor);
            setElapsed(elapsedSeconds(updated, updatedAt, nextAnchor));
            if (updated.running) {
                if (!soundMuted) await meditationSoundscape.resume();
            } else {
                meditationSoundscape.pause();
            }
        } catch (pauseError) {
            setError(pauseError instanceof Error ? pauseError.message : 'Could not update meditation.');
        } finally {
            sessionActionInFlightRef.current = false;
            setActionLoading(false);
        }
    };

    const finishSession = async () => {
        if (!session) return;
        setActionLoading(true);
        sessionMutationVersionRef.current += 1;
        sessionActionInFlightRef.current = true;
        setError(null);
        try {
            const finished = await meditationService.endSession(
                session.id,
                moodAfter,
                recordedDuration === 'intended' && elapsed >= session.intendedLength,
            );
            setCompletedSession(finished);
            setSession(null);
            setClientRunningAnchor(null);
            meditationSoundscape.stop();
            soundStartedByUserRef.current = false;
            setFinishDialogOpen(false);
            onSessionCompleted();
        } catch (finishError) {
            setError(finishError instanceof Error ? finishError.message : 'Could not finish meditation.');
        } finally {
            sessionActionInFlightRef.current = false;
            setActionLoading(false);
        }
    };

    const discardSession = async () => {
        if (!session) return;
        setActionLoading(true);
        sessionMutationVersionRef.current += 1;
        sessionActionInFlightRef.current = true;
        setError(null);
        try {
            await meditationService.discardSession(session.id);
            setSession(null);
            setClientRunningAnchor(null);
            meditationSoundscape.stop();
            soundStartedByUserRef.current = false;
            setFinishDialogOpen(false);
        } catch (discardError) {
            setError(discardError instanceof Error ? discardError.message : 'Could not dismiss meditation.');
        } finally {
            sessionActionInFlightRef.current = false;
            setActionLoading(false);
        }
    };

    const handleDurationChange = (value: number) => {
        setDurationMinutes(value);
        saveMeditationPreference(user?.id, { meditationDurationMinutes: value });
    };

    const handleBellsChange = (_event: Event, value: number | number[]) => {
        const nextValue = value as number;
        setNumIntervalBells(nextValue);
        saveMeditationPreference(user?.id, { meditationIntervalBells: nextValue });
    };

    if (isLoading || (loadedSettingsKey !== settingsStorageKey && settingsLoadFailedKey !== settingsStorageKey)) {
        return (
            <Box sx={{ width: '100%', p: { xs: 2, sm: 3, lg: 4 }, minHeight: { xs: 610, sm: 620, md: 620 }, boxSizing: 'border-box' }}>
                <Stack spacing={3}>
                    <Box>
                        <Skeleton variant="text" width="35%" height={48} />
                        <Skeleton variant="text" width="62%" />
                    </Box>
                    <Box>
                        <Skeleton variant="text" width="48%" />
                        <Skeleton variant="rounded" height={8} sx={{ mt: 1.5 }} />
                        <Skeleton variant="text" width="92%" />
                    </Box>
                    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                        <Skeleton variant="rounded" height={56} sx={{ flex: 1 }} />
                        <Skeleton variant="rounded" height={72} sx={{ flex: 1 }} />
                    </Stack>
                    <Box>
                        <Skeleton variant="text" width="42%" />
                        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                            <Skeleton variant="rounded" height={62} sx={{ flex: 1 }} />
                            <Skeleton variant="rounded" height={62} sx={{ flex: 1 }} />
                        </Stack>
                    </Box>
                    <Skeleton variant="rounded" width={170} height={44} />
                </Stack>
            </Box>
        );
    }

    return (
        <Box sx={{ width: '100%', p: { xs: 2, sm: 3, lg: 4 }, minHeight: { xs: 610, sm: 620, md: 620 }, boxSizing: 'border-box' }}>
            <Stack spacing={3}>
                <Box sx={{ textAlign: 'left' }}>
                    <Typography variant="h4" sx={{ fontWeight: 400, mb: 1 }}>
                        Meditation
                    </Typography>
                    <Typography color="text.secondary">
                        A quiet pause to return to yourself.
                    </Typography>
                </Box>

                {error && <Alert severity="error" onClose={() => setError(null)}>{error}</Alert>}

                {session ? (
                    <ActiveMeditation
                        session={session}
                        elapsed={elapsed}
                        remaining={remaining}
                        progress={progress}
                        sessionComplete={sessionComplete}
                        actionLoading={actionLoading}
                        selectedSound={selectedSound}
                        soundMuted={soundMuted}
                        onTogglePause={togglePause}
                        onSoundChange={handleSoundChange}
                        onToggleSound={toggleSound}
                        onFinish={() => {
                            setRecordedDuration(sessionComplete ? 'intended' : 'elapsed');
                            setFinishDialogOpen(true);
                        }}
                    />
                ) : (
                    <StartMeditation
                        mood={moodBefore}
                        durationMinutes={durationMinutes}
                        numIntervalBells={numIntervalBells}
                        bellDescription={bellDescription}
                        selectedSound={selectedSound}
                        actionLoading={actionLoading}
                        completedSession={completedSession}
                        onDismissCompleted={() => setCompletedSession(null)}
                        onMoodChange={setMoodBefore}
                        onDurationChange={handleDurationChange}
                        onBellsChange={handleBellsChange}
                        onSoundChange={handleSoundChange}
                        onStart={startSession}
                    />
                )}
            </Stack>

            <CompactPopover open={finishDialogOpen} onClose={() => !actionLoading && setFinishDialogOpen(false)} fullWidth maxWidth="xs">
                <DialogTitle>How do you feel now?</DialogTitle>
                <DialogContent>
                    <Typography color="text.secondary" sx={{ mb: 3 }}>
                        Save a quick check-in with this meditation session.
                    </Typography>
                    {session && session.intendedLength > 0 && elapsed >= session.intendedLength && (
                        <Box sx={{ mb: 2.5 }}>
                            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.75 }}>
                                Duration to record
                            </Typography>
                            <ToggleButtonGroup
                                exclusive
                                fullWidth
                                size="small"
                                value={recordedDuration}
                                onChange={(_, value: 'elapsed' | 'intended' | null) => {
                                    if (value) setRecordedDuration(value);
                                }}
                            >
                                <ToggleButton value="elapsed">Elapsed · {formatTime(elapsed)}</ToggleButton>
                                <ToggleButton value="intended">Planned · {formatTime(session.intendedLength)}</ToggleButton>
                            </ToggleButtonGroup>
                        </Box>
                    )}
                    <Slider
                        value={moodAfter}
                        min={MIN_MOOD}
                        max={MAX_MOOD}
                        marks
                        valueLabelDisplay="auto"
                        onChange={(_, value) => setMoodAfter(value as number)}
                    />
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 1 }}>
                        <Typography variant="body2" color="text.secondary">1 · Very low</Typography>
                        <Typography variant="body2" color="text.secondary">{moodAfter} · {moodLabel(moodAfter)}</Typography>
                    </Box>
                </DialogContent>
                <DialogActions sx={{ px: 3, pb: 2 }}>
                    <Button color="error" onClick={discardSession} disabled={actionLoading}>Dismiss session</Button>
                    <Button onClick={() => setFinishDialogOpen(false)} disabled={actionLoading}>Keep sitting</Button>
                    <Button variant="contained" onClick={finishSession} disabled={actionLoading}>
                        {actionLoading ? <CircularProgress size={18} color="inherit" /> : 'Save session'}
                    </Button>
                </DialogActions>
            </CompactPopover>

            <MeditationNavigationGuard
                session={startPending ? null : session}
                onSessionEnded={() => {
                    setSession(null);
                    setClientRunningAnchor(null);
                    meditationSoundscape.stop();
                    soundStartedByUserRef.current = false;
                    onSessionCompleted();
                }}
                onError={message => setError(message || null)}
            />
        </Box>
    );
}

interface StartMeditationProps {
    mood: number;
    durationMinutes: number;
    numIntervalBells: number;
    bellDescription: string;
    selectedSound: MeditationSoundId;
    actionLoading: boolean;
    completedSession: MeditationSession | null;
    onDismissCompleted: () => void;
    onMoodChange: (value: number) => void;
    onDurationChange: (value: number) => void;
    onBellsChange: (_event: Event, value: number | number[]) => void;
    onSoundChange: (sound: MeditationSoundId) => void;
    onStart: () => void;
}

function StartMeditation({
    mood,
    durationMinutes,
    numIntervalBells,
    bellDescription,
    selectedSound,
    actionLoading,
    completedSession,
    onDismissCompleted,
    onMoodChange,
    onDurationChange,
    onBellsChange,
    onSoundChange,
    onStart,
}: StartMeditationProps) {
    const [durationDraft, setDurationDraft] = useState(String(durationMinutes));
    const durationDraftDirtyRef = useRef(false);
    const parsedDurationDraft = durationDraft === '' ? null : Number(durationDraft);
    const durationDraftIsValid = parsedDurationDraft !== null
        && Number.isSafeInteger(parsedDurationDraft)
        && parsedDurationDraft >= MIN_MEDITATION_MINUTES
        && parsedDurationDraft <= MAX_MEDITATION_MINUTES;

    useEffect(() => {
        if (durationDraftDirtyRef.current) return;
        setDurationDraft(String(durationMinutes));
    }, [durationMinutes]);

    const commitDurationDraft = () => {
        if (parsedDurationDraft === null || !Number.isSafeInteger(parsedDurationDraft)) {
            setDurationDraft(String(durationMinutes));
            durationDraftDirtyRef.current = false;
            return;
        }

        const nextDuration = Math.min(
            MAX_MEDITATION_MINUTES,
            Math.max(MIN_MEDITATION_MINUTES, parsedDurationDraft),
        );
        setDurationDraft(String(nextDuration));
        durationDraftDirtyRef.current = false;
        if (nextDuration !== durationMinutes) onDurationChange(nextDuration);
    };

    return (
        <Stack spacing={2.5}>
            {completedSession && (
                <Alert severity="success" onClose={onDismissCompleted}>
                    Meditation saved — you spent {formatTime(durationInSeconds(completedSession.totalSessionTime))} in stillness.
                </Alert>
            )}

            <Box sx={{ py: { xs: 1, md: 2 }, textAlign: 'left' }}>
                <Stack spacing={3}>
                    <Box>
                        <Typography variant="h6" sx={{ mb: 0.5 }}>Settle in</Typography>
                        <Typography variant="body2" color="text.secondary">
                            Choose a length and check in with your mood before you begin.
                        </Typography>
                    </Box>

                    <Box>
                        <Typography variant="subtitle2" sx={{ mb: 1 }}>
                            How are you feeling? <Box component="span" color="text.secondary">{mood} · {moodLabel(mood)}</Box>
                        </Typography>
                        <Slider
                            value={mood}
                            min={MIN_MOOD}
                            max={MAX_MOOD}
                            marks
                            valueLabelDisplay="auto"
                            onChange={(_, value) => onMoodChange(value as number)}
                        />
                        <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                            <Typography variant="caption" color="text.secondary">Very low</Typography>
                            <Typography variant="caption" color="text.secondary">Very good</Typography>
                        </Box>
                    </Box>

                    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 2 }}>
                        <TextField
                            name="meditation-duration"
                            label="Session length (minutes)"
                            type="text"
                            value={durationDraft}
                            autoComplete="off"
                            error={durationDraft !== '' && !durationDraftIsValid}
                            helperText={durationDraft !== '' && !durationDraftIsValid
                                ? `Enter a whole number from ${MIN_MEDITATION_MINUTES} to ${MAX_MEDITATION_MINUTES}.`
                                : undefined}
                            onChange={event => {
                                if (/^\d*$/.test(event.target.value)) {
                                    durationDraftDirtyRef.current = true;
                                    setDurationDraft(event.target.value);
                                }
                            }}
                            onBlur={commitDurationDraft}
                            inputProps={{
                                inputMode: 'numeric',
                                onFocus: event => event.currentTarget.select(),
                                onClick: event => event.currentTarget.select(),
                            }}
                        />
                        <Box sx={{ px: 1 }}>
                            <Typography variant="subtitle2">Interval bells: {numIntervalBells}</Typography>
                            <Slider
                                value={numIntervalBells}
                                min={0}
                                max={10}
                                marks
                                valueLabelDisplay="auto"
                                onChange={onBellsChange}
                            />
                            <Typography variant="caption" color="text.secondary">{bellDescription}</Typography>
                        </Box>
                    </Box>

                    <Box>
                        <Typography variant="subtitle2" sx={{ mb: 1.25 }}>Choose a soundscape</Typography>
                        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)' }, gap: 1 }}>
                            {MEDITATION_SOUND_OPTIONS.map(option => {
                                const selected = selectedSound === option.id;
                                return (
                                    <Button
                                        key={option.id}
                                        variant={selected ? 'contained' : 'outlined'}
                                        color={selected ? 'primary' : 'inherit'}
                                        data-meditation-sound-preview="true"
                                        onClick={() => onSoundChange(option.id)}
                                        startIcon={<MusicNoteIcon />}
                                        sx={{
                                            justifyContent: 'flex-start',
                                            alignItems: 'flex-start',
                                            textAlign: 'left',
                                            borderRadius: 2,
                                            minHeight: 62,
                                            px: 1.5,
                                            py: 1,
                                            textTransform: 'none',
                                        }}
                                    >
                                        <Box>
                                            <Typography variant="body2" sx={{ fontWeight: 600 }}>{option.label}</Typography>
                                            <Typography variant="caption" sx={{ opacity: selected ? 0.85 : 0.7 }}>{option.description}</Typography>
                                        </Box>
                                    </Button>
                                );
                            })}
                        </Box>
                    </Box>

                    <Button
                        variant="contained"
                        size="large"
                        onClick={onStart}
                        disabled={actionLoading}
                        startIcon={actionLoading ? <CircularProgress size={19} color="inherit" /> : <PlayArrowIcon />}
                        sx={{ alignSelf: 'flex-start', borderRadius: 2, px: 3, textTransform: 'none' }}
                    >
                        {actionLoading ? 'Starting…' : 'Begin meditation'}
                    </Button>
                </Stack>
            </Box>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, color: 'text.secondary', px: 1 }}>
                <SelfImprovementIcon fontSize="small" />
                <Typography variant="body2">You can pause or finish whenever you need. Sessions end automatically after one hour.</Typography>
            </Box>
        </Stack>
    );
}

interface ActiveMeditationProps {
    session: MeditationSession;
    elapsed: number;
    remaining: number | null;
    progress: number;
    sessionComplete: boolean;
    actionLoading: boolean;
    selectedSound: MeditationSoundId;
    soundMuted: boolean;
    onTogglePause: () => void;
    onSoundChange: (sound: MeditationSoundId) => void;
    onToggleSound: () => void;
    onFinish: () => void;
}

function ActiveMeditation({
    session,
    elapsed,
    remaining,
    progress,
    sessionComplete,
    actionLoading,
    selectedSound,
    soundMuted,
    onTogglePause,
    onSoundChange,
    onToggleSound,
    onFinish,
}: ActiveMeditationProps) {
    return (
        <Box sx={{ py: { xs: 1, md: 2 } }}>
            <Stack spacing={3} alignItems="center">
                <Box sx={{ position: 'relative', display: 'inline-flex' }}>
                    <CircularProgress
                        variant="determinate"
                        value={100}
                        size={250}
                        thickness={1.5}
                        sx={{ color: 'action.hover' }}
                    />
                    <CircularProgress
                        variant="determinate"
                        value={progress}
                        size={250}
                        thickness={1.5}
                        sx={{ color: 'primary.main', position: 'absolute', left: 0 }}
                    />
                    <Box sx={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
                        <SelfImprovementIcon sx={{ fontSize: 34, color: 'primary.main', mb: 1 }} />
                        <Typography variant="h2" sx={{ ...TIMER_DIGITS_SX, fontWeight: 300 }}>
                            {remaining === null ? formatTime(elapsed) : formatTime(remaining)}
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                            {remaining === null ? 'elapsed' : sessionComplete ? 'time is up' : session.running ? 'remaining' : 'paused'}
                        </Typography>
                    </Box>
                </Box>

                <Box sx={{ textAlign: 'center' }}>
                    <Typography variant="h5" sx={{ mb: 0.75, fontWeight: 400 }}>
                        {sessionComplete ? 'Beautifully done.' : session.running ? 'Be here.' : 'Paused.'}
                    </Typography>
                    <Typography color="text.secondary">
                        {sessionComplete
                            ? 'Take a moment before you close the session.'
                            : `${session.numIntervalBells} interval bell${session.numIntervalBells === 1 ? '' : 's'} · ${session.intendedLength ? `${Math.round(session.intendedLength / 60)} minutes` : 'open-ended session'}`}
                    </Typography>
                </Box>

                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems="center">
                    <TextField
                        select
                        autoComplete="off"
                        size="small"
                        label="Soundscape"
                        value={selectedSound}
                        onChange={event => onSoundChange(event.target.value as MeditationSoundId)}
                        sx={{ minWidth: 190 }}
                    >
                        {MEDITATION_SOUND_OPTIONS.map(option => (
                            <MenuItem key={option.id} value={option.id}>{option.label}</MenuItem>
                        ))}
                    </TextField>
                    <Button
                        variant="outlined"
                        onClick={onToggleSound}
                        startIcon={soundMuted ? <VolumeOffIcon /> : <VolumeUpIcon />}
                        sx={{ borderRadius: 2, minWidth: 130, textTransform: 'none' }}
                    >
                        {soundMuted ? 'Sound off' : 'Mute sound'}
                    </Button>
                </Stack>

                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                    {!sessionComplete && (
                        <Button
                            variant="outlined"
                            onClick={onTogglePause}
                            disabled={actionLoading}
                            startIcon={session.running ? <PauseIcon /> : <PlayArrowIcon />}
                            sx={{ borderRadius: 2, minWidth: 140, textTransform: 'none' }}
                        >
                            {session.running ? 'Pause' : 'Resume'}
                        </Button>
                    )}
                    <Button
                        variant={sessionComplete ? 'contained' : 'text'}
                        color={sessionComplete ? 'primary' : 'inherit'}
                        onClick={onFinish}
                        disabled={actionLoading}
                        startIcon={<StopIcon />}
                        sx={{ borderRadius: 2, minWidth: 140, textTransform: 'none' }}
                    >
                        {sessionComplete ? 'Finish session' : 'End early'}
                    </Button>
                </Stack>
            </Stack>
        </Box>
    );
}

export default MeditationTimer;
