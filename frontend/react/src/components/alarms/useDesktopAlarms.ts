import { useEffect } from 'react';
import { desktopBridge } from '../../services/desktop';
import { Alarm, alarms } from '../../services/api/alarms';
import { getAuthCacheScope } from '../../services/utils/authHeaders';

export function useDesktopAlarms(loading: boolean, authenticated: boolean) {
    useEffect(() => {
        const sync = desktopBridge?.syncAlarms;
        if (!sync || loading) return;
        if (!authenticated) {
            void sync(null);
            return;
        }
        const owner = getAuthCacheScope();
        let active = true;
        let busy = false;
        let again = false;
        async function refresh() {
            if (busy) { again = true; return; }
            busy = true;
            try {
                const pending = await sync!(owner);
                for (const key of pending) {
                    if (!active || owner !== getAuthCacheScope()) return;
                    await alarms('handled', { key, action: 'DISMISSED' }, 'POST');
                }
                const next = await alarms<{ alarms: Alarm[] }>('upcoming?days=7');
                if (active && owner === getAuthCacheScope()) await sync!(owner, next.alarms, pending);
            } catch (error) {
                console.warn('Keeping the last desktop alarm schedule', error);
            } finally {
                busy = false;
                if (again && active) { again = false; void refresh(); }
            }
        }
        void refresh();
        const timer = window.setInterval(refresh, 60000);
        const unsubscribe = desktopBridge?.onAlarmChange?.(refresh);
        const events = ['online', 'focus', 'alarms-changed'];
        events.forEach(event => window.addEventListener(event, refresh));
        return () => {
            active = false;
            clearInterval(timer);
            unsubscribe?.();
            events.forEach(event => window.removeEventListener(event, refresh));
        };
    }, [loading, authenticated]);
}
