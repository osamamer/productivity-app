import { useEffect, useState } from 'react';
import { alarms, type AlarmPreferences, type AlarmSetting } from '../../services/api/alarms';

type Loaded = { prefs: AlarmPreferences; saved: AlarmSetting };

/** The alarm setting of `target` (such as `tasks/<id>`), read afresh each time `open` turns true. */
export function useAlarmSetting(target: string | undefined, open: boolean) {
    const [loaded, setLoaded] = useState<Loaded>();
    const [draft, setDraft] = useState<AlarmSetting>();
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        if (!target || !open) return undefined;
        let active = true;
        setLoaded(undefined);
        setDraft(undefined);
        setFailed(false);
        Promise.all([alarms<AlarmPreferences>('preferences'), alarms<AlarmSetting>(target)])
            .then(([prefs, saved]) => {
                if (!active) return;
                setLoaded({ prefs, saved });
                setDraft(saved);
            })
            .catch(cause => {
                console.error('Could not load the alarm setting:', cause);
                if (active) setFailed(true);
            });
        return () => { active = false; };
    }, [target, open]);
    const changed = Boolean(loaded && draft) && JSON.stringify(loaded?.saved) !== JSON.stringify(draft);
    return { prefs: loaded?.prefs, draft, setDraft, failed, changed };
}
