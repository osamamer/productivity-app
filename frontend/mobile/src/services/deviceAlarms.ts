import { useEffect } from 'react';
import { AppState } from 'react-native';
import { deviceAlarms } from '../../modules/claritard-alarms';
import { api } from './api';

let refresh = () => {};
export function refreshDeviceAlarms() { refresh(); }

export function useDeviceAlarms(owner: string | undefined, loading: boolean) {
  useEffect(() => {
    const native = deviceAlarms;
    if (!native || loading) return;
    if (!owner) {
      void native.sync('', null, []).catch(console.error);
      return;
    }
    let active = true;
    let busy = false;
    let again = false;
    const sync = async () => {
      if (busy) { again = true; return; }
      busy = true;
      try {
        const pending = await native.sync(owner, null, []);
        for (const key of pending) {
          if (!active) return;
          await api.alarms.dismiss(key);
        }
        const { alarms } = await api.alarms.upcoming();
        if (active) await native.sync(owner, JSON.stringify(alarms), pending);
      } catch (error) {
        console.warn('Keeping the last alarm schedule', error);
      } finally {
        busy = false;
        if (again && active) { again = false; void sync(); }
      }
    };
    refresh = sync;
    void sync();
    const timer = setInterval(sync, 60000);
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void sync();
    });
    return () => {
      active = false;
      refresh = () => {};
      clearInterval(timer);
      subscription.remove();
    };
  }, [loading, owner]);
}
