import { desktopBridge } from './desktop';

export type SystemNotificationOptions = NotificationOptions & {
    tag?: string;
    // ISO instant after which the notification is taken off the screen. Leave it out for
    // notifications that should stay until dismissed, like event and task reminders.
    expiresAt?: string | null;
};

// setTimeout overflows past about 24.8 days.
const MAX_TIMER_MS = 2 ** 31 - 1;

function supportsSystemNotifications(): boolean {
    return typeof window !== 'undefined'
        && 'Notification' in window
        && 'serviceWorker' in navigator;
}

export async function requestSystemNotificationPermission(): Promise<void> {
    if (desktopBridge) return;
    if (supportsSystemNotifications() && Notification.permission === 'default') {
        await Notification.requestPermission();
    }
}

function targetUrlOf(options?: SystemNotificationOptions): string | undefined {
    const data = options?.data as { targetUrl?: unknown } | undefined;
    return typeof data?.targetUrl === 'string' ? data.targetUrl : undefined;
}

/** Whether a notification that expires at `expiresAt` (ISO, or none) should be gone by `now`. */
export function hasExpired(expiresAt: unknown, now = Date.now()): boolean {
    if (typeof expiresAt !== 'string') return false;
    const time = Date.parse(expiresAt);
    return Number.isFinite(time) && time <= now;
}

/** An expiry `minutes` from now, for notifications the app raises itself. */
export function expiresIn(minutes: number, now = Date.now()): string {
    return new Date(now + minutes * 60_000).toISOString();
}

async function showDesktopNotification(title: string, options?: SystemNotificationOptions): Promise<boolean> {
    try {
        return await desktopBridge!.showNotification({
            title,
            body: options?.body,
            tag: options?.tag,
            targetUrl: targetUrlOf(options),
            expiresAt: options?.expiresAt ?? undefined,
        });
    } catch (error) {
        console.error('Failed to show desktop notification:', error);
        return false;
    }
}

function closeWhenExpired(registration: ServiceWorkerRegistration, tag: string, expiresAt: string): void {
    const delay = Math.min(Date.parse(expiresAt) - Date.now(), MAX_TIMER_MS);
    window.setTimeout(() => {
        void registration.getNotifications({ tag })
            .then(shown => shown.forEach(notification => notification.close()))
            .catch(error => console.error('Failed to close an expired notification:', error));
    }, Math.max(0, delay));
}

/**
 * Closes browser notifications whose expiry has passed, including ones the service worker
 * showed while no page was open. The desktop shell closes its own.
 */
export async function closeExpiredSystemNotifications(): Promise<void> {
    if (desktopBridge || !supportsSystemNotifications() || Notification.permission !== 'granted') return;
    try {
        const registration = await navigator.serviceWorker.ready;
        const now = Date.now();
        for (const notification of await registration.getNotifications()) {
            const data = notification.data as { expiresAt?: unknown } | null;
            if (hasExpired(data?.expiresAt, now)) notification.close();
        }
    } catch (error) {
        console.error('Failed to close expired notifications:', error);
    }
}

export async function showSystemNotification(
    title: string,
    options?: SystemNotificationOptions,
): Promise<boolean> {
    if (hasExpired(options?.expiresAt)) return true;
    if (desktopBridge) return showDesktopNotification(title, options);
    if (!supportsSystemNotifications() || Notification.permission !== 'granted') {
        return false;
    }

    try {
        const registration = await navigator.serviceWorker.ready;
        const existing = options?.tag
            ? await registration.getNotifications({ tag: options.tag })
            : [];
        if (existing.length === 0) {
            const { expiresAt, ...shown } = options ?? {};
            const data = expiresAt ? { ...(shown.data ?? {}), expiresAt } : shown.data;
            await registration.showNotification(title, { ...shown, data });
            if (expiresAt && shown.tag) closeWhenExpired(registration, shown.tag, expiresAt);
        }
        return true;
    } catch (error) {
        console.error('Failed to show system notification:', error);
        return false;
    }
}
