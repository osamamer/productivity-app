import { useEffect } from 'react';
import { useActivityTimer } from '../../hooks/useActivityTimer';
import { activityTimerStore } from '../../services/cache/activityTimerStore';
import { expiresIn, showSystemNotification } from '../../services/systemNotifications';

const TIME_UP_NOTIFICATION_MINUTES = 30;

// A countdown that ended long before the app noticed (it was closed) is not announced late.
const LATE_NOTICE_MS = 60_000;

/**
 * Says when a countdown reaches its end, from anywhere in the app. The countdown ends itself
 * then (the store drops it and the server records that end); this only tells the user, once.
 *
 * Limitation: only while the app is open; the server does not push this yet.
 */
export function ActivityTimerAlert() {
    // Keeps the timer loaded and refreshed, so its end is scheduled even with no timer view open.
    useActivityTimer();

    useEffect(() => {
        const notified = new Set<string>();
        return activityTimerStore.onCountdownFinished(session => {
            const key = `${session.id}:${session.targetEndAt}`;
            if (!session.targetEndAt || notified.has(key)) return;
            if (Date.now() - Date.parse(session.targetEndAt) > LATE_NOTICE_MS) return;
            notified.add(key);
            void showSystemNotification(`${session.title}: time's up`, {
                body: 'The time you set aside is over.',
                tag: `activity-timer-${session.id}`,
                data: { targetUrl: '/?mode=leisure' },
                expiresAt: expiresIn(TIME_UP_NOTIFICATION_MINUTES),
            });
        });
    }, []);

    return null;
}
