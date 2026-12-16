import { alarms } from '../../services/api/alarms';
import { useDesktopAlarms } from '../alarms/useDesktopAlarms';
import { Alert, Button, Snackbar } from '@mui/material';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useUser } from '../../hooks/useUser';
import { createAuthenticatedStompClient } from '../../services/authenticatedStompClient';
import { notificationService } from '../../services/api/notificationService';
import { playPomodoroTransitionSound } from '../../services/pomodoroTransitionSound';
import { closeExpiredSystemNotifications, showSystemNotification } from '../../services/systemNotifications';
import { useAppRefresh } from '../../hooks/useAppRefresh';
import { desktopBridge } from '../../services/desktop';
import { ApplicationNotification } from '../../types/ApplicationNotification';

const WS_URL = import.meta.env.VITE_WS_URL
    || `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}/ws`;
const DELIVERY_LEDGER_KEY = 'presented-notification-ids';
const MAX_LEDGER_SIZE = 200;

function notificationBody(notification: ApplicationNotification): string {
    if (notification.type !== 'CALENDAR_EVENT') {
        return notification.body || '';
    }
    const eventTime = notification.allDay
        ? 'All day'
        : new Date(notification.eventStart!).toLocaleString([], {
            dateStyle: 'medium',
            timeStyle: 'short',
        });
    return `Event reminder · ${eventTime}`;
}

function notificationSummary(notification: ApplicationNotification): string {
    const body = notificationBody(notification);
    return body ? `${notification.title} · ${body}` : notification.title;
}

function readDeliveryLedger(): string[] {
    try {
        const value = JSON.parse(localStorage.getItem(DELIVERY_LEDGER_KEY) || '[]');
        return Array.isArray(value) ? value.filter(item => typeof item === 'string') : [];
    } catch {
        return [];
    }
}

function rememberPresentation(notificationId: string): void {
    const ledger = readDeliveryLedger().filter(id => id !== notificationId);
    ledger.push(notificationId);
    localStorage.setItem(DELIVERY_LEDGER_KEY, JSON.stringify(ledger.slice(-MAX_LEDGER_SIZE)));
}

async function withNotificationLock(notificationId: string, work: () => Promise<void>): Promise<void> {
    if (!navigator.locks) {
        await work();
        return;
    }
    await navigator.locks.request(`notification-delivery-${notificationId}`, work);
}

export function NotificationCenter() {
    const { loading: userLoading, isAuthenticated } = useUser();
    useDesktopAlarms(userLoading, isAuthenticated);
    const navigate = useNavigate();
    const inFlight = useRef(new Set<string>());
    const queuedFallbacks = useRef(new Set<string>());
    const openedPushAcknowledgement = useRef<string | null>(null);
    const [fallbackQueue, setFallbackQueue] = useState<ApplicationNotification[]>([]);

    useAppRefresh(() => void closeExpiredSystemNotifications());

    // In the desktop app a clicked notification opens its page here instead of via the service worker.
    useEffect(() => desktopBridge?.onNotificationClick((targetUrl, id) => {
        if (id) void alarms('opened/' + encodeURIComponent(id), {}, 'POST')
            .catch(error => console.warn('Failed to record reminder click', error));
        navigate(targetUrl);
    }), [navigate]);

    const deliver = useCallback(async (notification: ApplicationNotification) => {
        if (inFlight.current.has(notification.notificationId)) return;
        inFlight.current.add(notification.notificationId);

        try {
            await withNotificationLock(notification.notificationId, async () => {
                if (!readDeliveryLedger().includes(notification.notificationId)) {
                    playPomodoroTransitionSound(notification.type);
                    const body = notificationBody(notification);
                    const systemNotificationShown = await showSystemNotification(notification.title, {
                        body,
                        tag: `productivity-${notification.notificationId}`,
                        data: { targetUrl: notification.targetUrl, notificationId: notification.notificationId },
                        expiresAt: notification.expiresAt,
                    });
                    if (systemNotificationShown) {
                        rememberPresentation(notification.notificationId);
                        try {
                            await notificationService.acknowledge(notification.notificationId);
                        } catch (error) {
                            console.error('Failed to acknowledge presented notification:', error);
                        }
                    } else if (!queuedFallbacks.current.has(notification.notificationId)) {
                        queuedFallbacks.current.add(notification.notificationId);
                        setFallbackQueue(current => [...current, notification]);
                    }
                } else {
                    try {
                        await notificationService.acknowledge(notification.notificationId);
                    } catch (error) {
                        console.error('Failed to acknowledge presented notification:', error);
                    }
                }
            });
        } finally {
            inFlight.current.delete(notification.notificationId);
        }
    }, []);

    useEffect(() => {
        const current = fallbackQueue[0];
        if (!current) return;

        rememberPresentation(current.notificationId);
        void notificationService.acknowledge(current.notificationId).catch(error => {
            console.error('Failed to acknowledge presented fallback notification:', error);
        });
    }, [fallbackQueue]);

    const acknowledgeOpenedPush = useCallback(async (notificationId: string) => {
        if (openedPushAcknowledgement.current === notificationId) return;
        openedPushAcknowledgement.current = notificationId;
        try {
            await alarms('opened/' + encodeURIComponent(notificationId), {}, 'POST');
            await notificationService.acknowledge(notificationId);
            const url = new URL(window.location.href);
            if (url.searchParams.get('_notificationId') === notificationId) {
                url.searchParams.delete('_notificationId');
                window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
            }
        } catch (error) {
            openedPushAcknowledgement.current = null;
            console.error('Failed to acknowledge opened browser notification:', error);
        }
    }, []);

    useEffect(() => {
        if (userLoading || !isAuthenticated) return;

        let active = true;
        const synchronize = async () => {
            try {
                const openedNotificationId = new URLSearchParams(window.location.search).get('_notificationId');
                if (openedNotificationId) void acknowledgeOpenedPush(openedNotificationId);
                const notifications = await notificationService.getDue();
                if (active) {
                    notifications.forEach(notification => {
                        if (notification.notificationId === openedNotificationId) {
                            void acknowledgeOpenedPush(notification.notificationId);
                        } else {
                            void deliver(notification);
                        }
                    });
                }
            } catch (error) {
                console.error('Failed to synchronize notifications:', error);
            }
        };

        const client = createAuthenticatedStompClient(WS_URL);
        client.onConnect = () => {
            client.subscribe('/user/queue/notifications', message => {
                try {
                    void deliver(JSON.parse(message.body) as ApplicationNotification);
                } catch (error) {
                    console.error('Failed to read notification push:', error);
                }
            });
            void synchronize();
        };
        client.onWebSocketError = error => console.error('Notification WebSocket error:', error);
        client.onStompError = frame => console.error('Notification STOMP error:', frame.headers.message);

        const recoverWhenVisible = () => {
            if (document.visibilityState === 'visible') void synchronize();
        };
        const recoverWhenFocused = () => void synchronize();
        const recoveryInterval = window.setInterval(synchronize, 30_000);
        document.addEventListener('visibilitychange', recoverWhenVisible);
        window.addEventListener('focus', recoverWhenFocused);
        window.addEventListener('online', recoverWhenFocused);
        client.activate();
        void synchronize();

        return () => {
            active = false;
            window.clearInterval(recoveryInterval);
            document.removeEventListener('visibilitychange', recoverWhenVisible);
            window.removeEventListener('focus', recoverWhenFocused);
            window.removeEventListener('online', recoverWhenFocused);
            void client.deactivate();
        };
    }, [acknowledgeOpenedPush, deliver, isAuthenticated, userLoading]);

    const currentFallback = fallbackQueue[0] || null;
    const closeFallback = () => setFallbackQueue(current => {
        if (current[0]) queuedFallbacks.current.delete(current[0].notificationId);
        return current.slice(1);
    });
    const openFallback = () => {
        if (currentFallback) void alarms('opened/' + encodeURIComponent(currentFallback.notificationId), {}, 'POST')
            .catch(error => console.warn('Failed to record reminder click', error));
        if (currentFallback?.targetUrl) navigate(currentFallback.targetUrl);
        closeFallback();
    };

    return (
        <Snackbar key={currentFallback?.notificationId} open={Boolean(currentFallback)} autoHideDuration={10000}
                  onClose={closeFallback} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}>
            <Alert severity="info" variant="filled" onClose={closeFallback}
                   action={currentFallback?.targetUrl ? (
                       <Button color="inherit" size="small" onClick={openFallback}>Open</Button>
                   ) : undefined}>
                {currentFallback && notificationSummary(currentFallback)}
            </Alert>
        </Snackbar>
    );
}
