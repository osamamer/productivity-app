import { ReactNode, useMemo, useState } from 'react';
import { Alert, Box, Link, Skeleton, Snackbar, TextField, Typography } from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import { addDays, format, startOfDay } from 'date-fns';
import { PageWrapper } from '../PageWrapper';
import { ACTIVITY_COLOR_ORDER, activityHex } from '../activity/activityColors';
import { useActivities } from '../../hooks/useActivities';
import { useActivityTimer, useNow } from '../../hooks/useActivityTimer';
import { useDayOverview } from '../../hooks/useDayOverview';
import { useUser } from '../../hooks/useUser';
import { activityStore } from '../../services/cache/activityStore';
import { activityTimerStore } from '../../services/cache/activityTimerStore';
import { Activity, ActivityColor, ActivityInput } from '../../types/Activity';
import { ActivitySession } from '../../types/ActivitySession';
import { isDesktopApp } from '../../services/desktop';
import { formatScreenDuration } from '../day/screenTimeText';
import { useScreenTime } from '../day/useScreenTime';
import { homeGreeting } from '../../pages/home/homeGreeting';
import { HOME_MODE_CONTENT_CLASS } from '../../pages/home/homeModeTransition';
import { useFirstOpenToday } from '../../pages/home/firstOpenToday';
import { ActivityCard, CardAnchor } from './ActivityCard';
import { ActivityEditPopover } from './ActivityEditPopover';
import { RunningTimerCard } from './RunningTimerCard';
import { SuggestedActivities } from './SuggestedActivities';
import { TimedTodayList } from './TimedTodayList';
import { timerClock } from './timerClock';
import { leisureTimeByActivity } from './leisureTime';
import { activityInUse, AppSuggestion, appSuggestions, timeByApp } from './leisureScreenTime';

const MINUTE = 60_000;
const APP_SUGGESTIONS = 3;
const NO_ASSIGNMENTS: Record<string, string> = {};

/** The leisure counterpart of the Home task input: adds an activity. */
function AddActivityInput({ onAdd }: { onAdd: (name: string) => Promise<void> }) {
    const [name, setName] = useState('');
    return (
        <Box component="form" onSubmit={event => {
            event.preventDefault();
            if (name.trim()) void onAdd(name.trim()).then(() => setName(''));
        }}>
            <TextField
                variant="standard"
                fullWidth
                placeholder="Add an activity..."
                value={name}
                autoComplete="off"
                onChange={event => setName(event.target.value)}
                inputProps={{ 'aria-label': 'Add an activity', maxLength: 60 }}
            />
        </Box>
    );
}

/**
 * The leisure side of Home: your activities as big cards. Their time comes by itself from the apps
 * connected to them (desktop screen time); a timer is there for things away from the computer,
 * but nothing needs logging.
 */
export function LeisureHome({ modeSwitch, eveningStarted = false }: { modeSwitch: ReactNode; eveningStarted?: boolean }) {
    const { user } = useUser();
    const firstOpen = useFirstOpenToday();
    const { current: session, loaded } = useActivityTimer();
    const now = useNow(true, session && !session.paused ? 1000 : 30_000);
    const { overview } = useDayOverview(format(now, 'yyyy-MM-dd'));
    const activities = useActivities();
    const dayStart = startOfDay(now).getTime();
    const todayWindow = useMemo(() => ({ start: dayStart, end: addDays(dayStart, 1).getTime() }), [dayStart]);
    const screen = useScreenTime(todayWindow);
    const [editing, setEditing] = useState<{ activityId: string; anchor: CardAnchor } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    const tracking = Boolean(screen.status?.settings.enabled);
    const activityByApp = screen.status?.settings.activityByApp ?? NO_ASSIGNMENTS;
    const segments = useMemo(() => screen.range?.segments ?? [], [screen.range]);
    const apps = useMemo(() => screen.range?.apps ?? {}, [screen.range]);
    const appMs = useMemo(() => timeByApp(segments), [segments]);
    const inUse = activityInUse(segments, activityByApp, now);

    const sessions = useMemo(() => {
        const listed = overview?.activitySessions ?? [];
        // The running timer may be newer than the overview.
        return session && !listed.some(item => item.id === session.id) ? [...listed, session] : listed;
    }, [overview, session]);
    const todayMs = useMemo(
        () => leisureTimeByActivity(sessions, segments, activityByApp, todayWindow, now),
        [sessions, segments, activityByApp, todayWindow, now],
    );

    const report = (failure: string) => (cause: unknown) => {
        console.error(failure, cause);
        setError(failure);
    };
    const nextColor = (): ActivityColor => ACTIVITY_COLOR_ORDER[(activities?.length ?? 0) % ACTIVITY_COLOR_ORDER.length];
    const create = (name: string, color: ActivityColor = nextColor()) => {
        setError(null);
        return activityStore.create({ name, color, displayOrder: activities?.length ?? 0 });
    };
    const addActivity = (name: string, color?: ActivityColor) => create(name, color).then(() => undefined, report('Could not add the activity.'));
    const addApp = async ({ app }: AppSuggestion) => {
        try {
            const activity = await create(app.name);
            await screen.assignActivity?.(app.id, activity.id);
        } catch (cause) {
            report('Could not add the activity.')(cause);
        }
    };
    const update = (activity: Activity, input: ActivityInput) =>
        activityStore.update(activity.id, input).catch(report('Could not save the activity.'));
    const remove = (activity: Activity) => {
        setEditing(null);
        activityStore.remove(activity.id).catch(report('Could not delete the activity.'));
    };
    const startTimer = (activity: Activity) => async (minutes: number) => {
        await activityTimerStore.start({
            activityId: activity.id,
            title: activity.name,
            targetEndAt: minutes > 0 ? new Date(Date.now() + minutes * MINUTE).toISOString() : null,
        });
        setEditing(null);
    };

    const subtitle = (activity: Activity, connected: number): string | null => {
        const ms = todayMs.get(activity.id) ?? 0;
        if (ms > 0) return `${formatScreenDuration(ms)} today`;
        if (tracking && connected === 0) return 'Connect an app';
        return null;
    };

    const renderCard = (activity: Activity) => {
        const connectedApps = Object.keys(activityByApp).filter(appId => activityByApp[appId] === activity.id);
        return (
            <ActivityCard
                key={activity.id}
                name={activity.name}
                color={activityHex(activity.color, '#7a8597')}
                subtitle={subtitle(activity, connectedApps.length)}
                live={inUse === activity.id || session?.activityId === activity.id}
                apps={connectedApps.flatMap(appId => apps[appId] ? [apps[appId]] : [])}
                onOpen={anchor => setEditing({ activityId: activity.id, anchor })}
            />
        );
    };

    const timerCard = (running: ActivitySession) => {
        const activity = activities?.find(item => item.id === running.activityId);
        return (
            <RunningTimerCard
                session={running}
                color={activityHex(activity?.color, '#7a8597')}
                clock={timerClock(running, now)}
                onStopped={elapsedMs => setNotice(`Logged ${formatScreenDuration(elapsedMs)} to ${running.title}.`)}
            />
        );
    };

    const editingActivity = editing && activities?.find(activity => activity.id === editing.activityId);
    const firstName = user?.firstName || user?.username || '';

    return (
        <PageWrapper>
            <Box sx={{ position: 'relative', flex: 1 }}>
                {modeSwitch}
                <Box className={HOME_MODE_CONTENT_CLASS} sx={{ maxWidth: 820, width: '100%', mx: 'auto', pt: 10, pb: 8, px: 2 }}>
                    <Typography variant="h4" color="text.secondary" sx={{ mb: 4, fontWeight: 400 }}>
                        {homeGreeting({
                            now: new Date(now), firstName, mode: 'leisure', timerRunning: Boolean(session && !session.paused),
                            eveningStarted, firstOpenToday: firstOpen,
                        })}
                    </Typography>

                    {error && <Alert severity="error" onClose={() => setError(null)} sx={{ mb: 2 }}>{error}</Alert>}
                    {session && timerCard(session)}

                    {!loaded || activities === null ? (
                        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 2 }}>
                            {[0, 1, 2].map(index => <Skeleton key={index} variant="rounded" height={156} sx={{ borderRadius: 4 }} />)}
                        </Box>
                    ) : (
                        <>
                            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 2 }}>
                                {activities.map(renderCard)}
                            </Box>
                            <Box sx={{
                                mt: 2, px: 2, py: 1, borderRadius: 3, border: 1, borderColor: 'divider',
                                '& .MuiInput-underline:before, & .MuiInput-underline:after, & .MuiInput-underline:hover:not(.Mui-disabled):before': { borderBottom: 'none' },
                            }}>
                                <AddActivityInput onAdd={name => addActivity(name)} />
                            </Box>
                            {isDesktopApp && screen.status && !tracking && (
                                <Typography variant="body2" color="text.secondary" sx={{ mt: 2, textAlign: 'left' }}>
                                    Turn on <Link component={RouterLink} to="/wellbeing">screen time</Link> and activities count
                                    themselves from the apps you connect.
                                </Typography>
                            )}
                            <SuggestedActivities
                                activityNames={activities.map(activity => activity.name)}
                                hour={new Date(now).getHours()}
                                apps={screen.assignActivity ? appSuggestions(appMs, apps, activityByApp, APP_SUGGESTIONS) : []}
                                onAddIdea={addActivity}
                                onAddApp={addApp}
                            />
                            {sessions.length > 0 && <TimedTodayList sessions={sessions} activities={activities} today={todayWindow} now={now} />}
                        </>
                    )}
                </Box>
                {editingActivity && editing && (
                    <ActivityEditPopover
                        key={editingActivity.id}
                        activity={editingActivity}
                        activities={activities ?? []}
                        anchor={editing.anchor}
                        screenTime={screen.assignActivity && tracking ? {
                            todayApps: Object.values(apps),
                            activityByApp,
                            assign: (appId, activityId) => void screen.assignActivity?.(appId, activityId),
                        } : null}
                        onClose={() => setEditing(null)}
                        onSave={input => void update(editingActivity, input)}
                        onDelete={() => remove(editingActivity)}
                        onStartTimer={startTimer(editingActivity)}
                    />
                )}
                <Snackbar
                    open={notice !== null}
                    autoHideDuration={4000}
                    onClose={() => setNotice(null)}
                    anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
                >
                    <Alert severity="success" variant="filled" onClose={() => setNotice(null)}>{notice}</Alert>
                </Snackbar>
            </Box>
        </PageWrapper>
    );
}
