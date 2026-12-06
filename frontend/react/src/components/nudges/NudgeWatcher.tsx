import { useEffect, useRef } from 'react';
import { useEvening } from '../../hooks/useEvening';
import { useNudges } from '../../hooks/useNudges';
import { taskService } from '../../services/api/taskService';
import { activityTimerStore } from '../../services/cache/activityTimerStore';
import { nudgeStore } from '../../services/cache/nudgeStore';
import { loadPathsOverview } from '../../services/cache/pathsOverviewCache';
import { desktopUsage, type UsageSegment } from '../../services/desktop';
import { expiresIn, showSystemNotification } from '../../services/systemNotifications';

const NUDGE_NOTIFICATION_MINUTES = 60;
import type { NudgeKind, NudgeState } from '../../types/Nudge';
import { getDriftApps } from './driftApps';
import { canNudge, DRIFT_WINDOW_MINUTES, dueNudge } from './nudgeRules';

const CHECK_EVERY_MS = 60_000;

const TITLES: Record<NudgeKind, string> = {
    FOR_ME: 'Your thing is still waiting',
    DRIFT: 'Still planning to start?',
    PATH: 'This week can still be saved',
    POSTPONED: 'One task keeps moving',
};

async function driftSegments(state: NudgeState, now: Date): Promise<UsageSegment[]> {
    const apps = getDriftApps();
    if (!desktopUsage || !state.preference.drift || apps.length === 0) return [];
    const range = await desktopUsage.getRange(now.getTime() - DRIFT_WINDOW_MINUTES * 60_000, now.getTime());
    return range.segments.filter(segment => apps.includes(segment.appId));
}

async function check(state: NudgeState): Promise<void> {
    const now = new Date();
    if (!canNudge(state, now)) return;
    const [todayTasks, paths, segments] = await Promise.all([
        taskService.getTodayTasks(),
        state.preference.path ? loadPathsOverview(state.date) : null,
        driftSegments(state, now),
    ]);
    const due = dueNudge({ now, state, todayTasks, paths, driftSegments: segments });
    if (!due) return;
    const saved = await nudgeStore.show(state.date, due.kind, due.subject);
    if (!saved.recent.some(nudge => nudge.date === state.date && nudge.kind === due.kind)) return;
    await showSystemNotification(TITLES[due.kind], {
        body: 'Open Claritard to choose what to do.',
        tag: `nudge-${state.date}-${due.kind}`,
        data: { targetUrl: '/' },
        expiresAt: expiresIn(NUDGE_NOTIFICATION_MINUTES),
    });
}

/**
 * Looks once a minute for a nudge that is due. Stays quiet during focus sessions and activity
 * timers, from half an hour before the evening, and on an evening out.
 *
 * Limitation: only while the app is running, hidden in the tray included; the server sends none.
 */
export function NudgeWatcher({ focusRunning }: { focusRunning: boolean }) {
    const { date, phase, evening } = useEvening();
    const state = useNudges(date);
    const checking = useRef(false);
    const quiet = focusRunning || phase !== 'day' || Boolean(evening?.answer);

    useEffect(() => {
        if (!state?.preference.enabled || quiet) return undefined;
        const run = () => {
            if (checking.current || activityTimerStore.snapshot().current) return;
            checking.current = true;
            check(state)
                .catch(error => console.error('Could not check for nudges:', error))
                .finally(() => { checking.current = false; });
        };
        run();
        const timer = window.setInterval(run, CHECK_EVERY_MS);
        return () => window.clearInterval(timer);
    }, [quiet, state]);

    return null;
}
