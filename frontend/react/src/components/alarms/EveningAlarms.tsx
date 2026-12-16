import { useEffect, useState } from 'react';
import { Alert, Box, Button, Checkbox, Chip, FormControlLabel, Stack, Typography } from '@mui/material';
import { Alarm, AlarmPreferences, alarms } from '../../services/api/alarms';
import { AppTimeField } from '../input/AppPickerFields';
import { Options } from './Options';

const days = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];

export function EveningAlarms({ prefs, change }: { prefs: AlarmPreferences; change: (v: AlarmPreferences) => void }) {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return <>{(['wake', 'bedtime'] as const).map(kind => {
        const selected = prefs[`${kind}Days`];
        const options = prefs[`${kind}Options`];
        const enabled = prefs[`${kind}Enabled`];
        return <Stack key={kind} spacing={1.5}>
            <FormControlLabel label={kind === 'wake' ? 'Wake-up alarm' : 'Bedtime alarm'}
                control={<Checkbox checked={enabled} onChange={(_, on) => change({
                    ...prefs, [`${kind}Enabled`]: on, timeZone: kind === 'wake' && on ? zone : prefs.timeZone,
                })} />} />
            {enabled && <>
                {kind === 'wake' ? <>
                    <AppTimeField label="Wake up at" value={prefs.wakeTime.slice(0, 5)} clearable={false}
                        onChange={wakeTime => change({ ...prefs, wakeTime, timeZone: zone })} />
                    <Typography variant="caption">{prefs.timeZone}</Typography>
                </> : <Typography variant="body2">Uses the bedtime in Evening settings. Turn on Protect my evening to ring on nights you stay in.</Typography>}
                <Typography variant="caption">{selected.length ? 'Repeat on selected days' : 'Every day'}</Typography>
                <Stack direction="row" gap={0.5} flexWrap="wrap">
                    {days.map(day => <Chip key={day} size="small" label={day.slice(0, 3)} aria-pressed={selected.includes(day)}
                        color={selected.includes(day) ? 'primary' : 'default'}
                        onClick={() => change({ ...prefs, [`${kind}Days`]: selected.includes(day)
                            ? selected.filter(d => d !== day) : [...selected, day] })} />)}
                </Stack>
                <FormControlLabel label="Customize this alarm" control={<Checkbox checked={!!options}
                    onChange={(_, on) => change({ ...prefs, [`${kind}Options`]: on ? prefs.defaults : null })} />} />
                {options && <Options value={options} change={value => change({ ...prefs, [`${kind}Options`]: value })} />}
            </>}
        </Stack>;
    })}</>;
}

export function UpcomingAlarms() {
    const [items, setItems] = useState<Alarm[]>([]);
    const [skipped, setSkipped] = useState<string[]>([]);
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        alarms<{ alarms: Alarm[] }>('upcoming?days=7').then(data => setItems(data.alarms)).catch(() => setFailed(true));
    }, []);
    async function skip(key: string, undo: boolean) {
        setBusy(true);
        try {
            if (undo) await alarms('skipped?key=' + encodeURIComponent(key), undefined, 'DELETE');
            else await alarms('handled', { key, action: 'SKIPPED' }, 'POST');
            setSkipped(current => undo ? current.filter(k => k !== key) : [...current, key]);
            setFailed(false);
        } catch {
            setFailed(true);
        } finally {
            setBusy(false);
        }
    }
    if (failed && !items.length) return <Alert severity="warning">Could not load upcoming alarms.</Alert>;
    if (!items.length) return null;
    return <Box>
        <Typography variant="subtitle1">Saved alarms · next seven days</Typography>
        {failed && <Alert severity="warning">Could not change this alarm.</Alert>}
        <Box sx={{ maxHeight: 210, overflowY: 'auto' }}>
            {items.map(item => <Stack key={item.key} direction="row" alignItems="center" spacing={1}>
                <Box flex={1} minWidth={0}>
                    <Typography noWrap>{item.title}</Typography>
                    <Typography variant="caption">{new Date(item.at).toLocaleString()}</Typography>
                </Box>
                <Button size="small" disabled={busy} onClick={() => void skip(item.key, skipped.includes(item.key))}>
                    {skipped.includes(item.key) ? 'Undo skip' : 'Skip next'}
                </Button>
            </Stack>)}
        </Box>
    </Box>;
}
