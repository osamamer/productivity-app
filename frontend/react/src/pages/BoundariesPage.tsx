import { useCallback, useEffect, useRef, useState } from 'react';
import { featureDescriptions } from '../../../shared/featureDescriptions';
import { Alert, Box, Snackbar, Typography } from '@mui/material';
import { Navigate } from 'react-router-dom';
import { AppPausesSection } from '../components/boundaries/AppPausesSection';
import { SiteTimersSection } from '../components/boundaries/SiteTimersSection';
import { BoundaryEditLockCard } from '../components/boundaries/BoundaryEditLockCard';
import { CountdownDisplaySection } from '../components/boundaries/CountdownDisplaySection';
import { BoundaryStatusSection } from '../components/boundaries/BoundaryStatusSection';
import { useBoundaryEditLock } from '../components/boundaries/useBoundaryEditLock';
import { sectionIdFor, type BoundaryFocus } from '../components/boundaries/boundaryFocus';
import { TIMEOUT_STATE_KEY, timeoutStateResource } from '../services/cache/wellbeingCache';
import { desktopTimeouts, type DesktopTimeouts, type TimeoutState } from '../services/desktop';
import { keepUnchanged } from '../services/utils/keepUnchanged';

const REFRESH_MS = 5000;

type Notice = { severity: 'success' | 'error'; message: string };

/** App pauses, daily limits and Firefox site timers enforced by the desktop app. */
export function BoundariesPage() {
    if (!desktopTimeouts) return <Navigate to="/wellbeing" replace />;
    return <Boundaries timeouts={desktopTimeouts} />;
}

function Boundaries({ timeouts }: { timeouts: DesktopTimeouts }) {
    const [state, setState] = useState<TimeoutState | null>(() => timeoutStateResource.peek(TIMEOUT_STATE_KEY)?.value ?? null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [notice, setNotice] = useState<Notice | null>(null);
    const [focus, setFocus] = useState<BoundaryFocus | null>(null);

    const editLock = useBoundaryEditLock(timeouts);
    const refreshState = useRef({ latestRequest: 0 });

    const refresh = useCallback(async () => {
        const requests = refreshState.current;
        const request = ++requests.latestRequest;
        try {
            const next = await timeouts.getState();
            if (request !== requests.latestRequest) return;
            timeoutStateResource.set(TIMEOUT_STATE_KEY, next);
            setState(current => (current ? keepUnchanged(current, next) : next));
            setLoadError(null);
        } catch (error) {
            if (request !== requests.latestRequest) return;
            console.error('Could not load app timeouts:', error);
            setLoadError(error instanceof Error ? error.message : String(error));
        }
    }, [timeouts]);

    useEffect(() => {
        const requests = refreshState.current;
        void refresh();
        // Picks up apps installed meanwhile and the Firefox session countdown.
        const interval = window.setInterval(() => void refresh(), REFRESH_MS);
        const unsubscribe = timeouts.onStatusChange?.(refresh);
        return () => {
            requests.latestRequest++;
            window.clearInterval(interval);
            unsubscribe?.();
        };
    }, [refresh, timeouts]);

    const onChanged = useCallback((message: string) => {
        setNotice({ severity: 'success', message });
        void refresh();
    }, [refresh]);
    const onError = useCallback((message: string) => setNotice({ severity: 'error', message }), []);

    const locked = !editLock.editable;
    const openBoundary = useCallback((key: string) => setFocus(current => ({ key, seq: (current?.seq ?? 0) + 1 })), []);

    useEffect(() => {
        if (!focus) return;
        document.getElementById(sectionIdFor(focus.key))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, [focus]);

    return (
        <>
            <Typography color="text.secondary" sx={{ mb: { xs: 2, md: 3 }, maxWidth: 640, textAlign: 'left' }}>
                {featureDescriptions.boundaries}
            </Typography>

            {loadError && <Alert severity="error" sx={{ mb: 2, borderRadius: 2 }}>{loadError}</Alert>}

            {state && (
                <Box sx={{ display: 'grid', gap: 3 }}>
                    <BoundaryStatusSection state={state} onOpen={openBoundary} />
                    <BoundaryEditLockCard lock={editLock} onError={onError} />
                    <AppPausesSection
                        apps={state.apps}
                        timeouts={timeouts}
                        locked={locked}
                        windowControl={state.windowControl ?? false}
                        focus={focus}
                        onChanged={onChanged}
                        onError={onError}
                    />
                    <SiteTimersSection urls={state.urls} browser={state.browser} timeouts={timeouts} locked={locked} focus={focus} onChanged={onChanged} onError={onError} />
                    {timeouts.setCountdownDisplay && (
                        <CountdownDisplaySection
                            display={state.countdownDisplay ?? 'window'}
                            homeCounters={state.countdowns !== undefined}
                            setDisplay={timeouts.setCountdownDisplay}
                            onChanged={onChanged}
                            onError={onError}
                        />
                    )}
                </Box>
            )}

            <Snackbar
                open={notice !== null}
                autoHideDuration={notice?.severity === 'error' ? 8000 : 4000}
                onClose={() => setNotice(null)}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
            >
                {notice ? (
                    <Alert severity={notice.severity} variant="filled" onClose={() => setNotice(null)} sx={{ borderRadius: 2 }}>
                        {notice.message}
                    </Alert>
                ) : undefined}
            </Snackbar>
        </>
    );
}

export default BoundariesPage;
