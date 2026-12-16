import { useEffect, useState } from 'react';
import { Alert, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel,
    MenuItem, Stack, TextField, Typography } from '@mui/material';
import { alarms, AlarmPreferences, AlarmSetting, RingOptions } from '../../services/api/alarms';

function Options({ value, change }: { value: RingOptions; change: (options: RingOptions) => void }) {
    const fields = [
        ['volume', 'Volume (%)', 0, 100], ['riseSeconds', 'Fade in (seconds)', 0, 300],
        ['snoozeMinutes', 'Snooze (minutes)', 1, 60], ['maxSnoozes', 'Maximum snoozes', 0, 10],
    ] as const;
    return <>
        <TextField select label="Sound" value={value.sound}
            onChange={e => change({ ...value, sound: e.target.value as RingOptions['sound'] })}>
            {['Chime', 'Beacon', 'Pulse', 'Dawn'].map(name =>
                <MenuItem key={name} value={name.toUpperCase()}>{name}</MenuItem>)}
        </TextField>
        <Stack direction="row" useFlexGap flexWrap="wrap" gap={2}>
            {fields.map(([key, label, min, max]) => <TextField key={key} required type="number" label={label}
                sx={{ flex: '1 1 160px' }} slotProps={{ htmlInput: { min, max } }} value={value[key] ?? ''}
                onChange={e => change({ ...value, [key]: e.target.value === '' ? null : Number(e.target.value) })} />)}
        </Stack>
        <FormControlLabel label="Vibrate on Android" control={<Checkbox checked={value.vibrate}
            onChange={(_, vibrate) => change({ ...value, vibrate })} />} />
        <FormControlLabel label="Type a phrase to dismiss" control={<Checkbox checked={value.challenge === 'PHRASE'}
            onChange={(_, checked) => change({ ...value, challenge: checked ? 'PHRASE' : 'NONE' })} />} />
    </>;
}

interface Props { target?: string; repeating?: boolean; occurrenceKey?: string }

export function AlarmSettings(props: Props) {
    const [open, setOpen] = useState(false);
    return <>
        <Button size="small" onClick={() => setOpen(true)}>{props.target ? 'Reminder delivery' : 'Alarm settings'}</Button>
        {open && <Editor key={props.target} {...props} close={() => setOpen(false)} />}
    </>;
}

function Editor({ target, repeating, occurrenceKey, close }: Props & { close: () => void }) {
    const [prefs, setPrefs] = useState<AlarmPreferences>();
    const [setting, setSetting] = useState<AlarmSetting>();
    const [series, setSeries] = useState(false);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        let active = true;
        const query = occurrenceKey ? '?occurrenceKey=' + encodeURIComponent(occurrenceKey) : '';
        Promise.all([alarms<AlarmPreferences>('preferences'), target && alarms<AlarmSetting>(target + query)])
            .then(([preferences, current]) => {
                if (!active) return;
                setPrefs(preferences);
                if (current) setSetting(current);
            }).catch(() => setError('Could not load alarm settings.'));
        return () => { active = false; };
    }, [target, occurrenceKey]);

    async function save() {
        if (!prefs || busy) return;
        setBusy(true);
        try {
            await alarms(target ?? 'preferences', target
                ? { ...setting, scope: series ? 'SERIES' : 'OCCURRENCE', occurrenceKey }
                : prefs);
            close();
        } catch {
            setError('Could not save alarm settings. Check the values and try again.');
            setBusy(false);
        }
    }

    return <Dialog open fullWidth maxWidth="xs" onClose={busy ? undefined : close}
        onClick={e => e.stopPropagation()}>
        <form onSubmit={e => { e.preventDefault(); e.stopPropagation(); void save(); }}>
            <DialogTitle>{target ? 'Reminder delivery' : 'Alarm settings'}</DialogTitle>
            <DialogContent>
                <Stack spacing={2} pt={1}>
                    <Typography variant="body2">Alarms ring on synced Android and desktop devices. Browsers stay silent.</Typography>
                    {error && <Alert severity="error">{error}</Alert>}
                    {!prefs && !error && <Typography>Loading settings…</Typography>}
                    {prefs && !target && <>
                        <Options value={prefs.defaults} change={defaults => setPrefs({ ...prefs, defaults })} />
                        <TextField label="Default escalation delay (minutes)" type="number" required
                            slotProps={{ htmlInput: { min: 1, max: 240 } }} value={prefs.escalateAfterMinutes || ''}
                            onChange={e => setPrefs({ ...prefs, escalateAfterMinutes: Number(e.target.value) })} />
                    </>}
                    {prefs && setting && <>
                        <TextField select label="Deliver as" value={setting.kind}
                            onChange={e => setSetting({ kind: e.target.value as AlarmSetting['kind'], options: null, escalateAfterMinutes: null })}>
                            <MenuItem value="NOTIFICATION">Notification</MenuItem>
                            <MenuItem value="ALARM">Alarm</MenuItem>
                        </TextField>
                        {setting.kind === 'NOTIFICATION' && <FormControlLabel label="Ring if unopened"
                            control={<Checkbox checked={setting.escalateAfterMinutes !== null}
                                onChange={(_, on) => setSetting({ ...setting, escalateAfterMinutes: on ? prefs.escalateAfterMinutes : null, options: null })} />} />}
                        {setting.escalateAfterMinutes !== null && <TextField type="number" required label="Ring after (minutes)"
                            slotProps={{ htmlInput: { min: 1, max: 240 } }} value={setting.escalateAfterMinutes || ''}
                            onChange={e => setSetting({ ...setting, escalateAfterMinutes: Number(e.target.value) })} />}
                        {(setting.kind === 'ALARM' || setting.escalateAfterMinutes !== null) &&
                            <FormControlLabel label="Customize this alarm" control={<Checkbox checked={!!setting.options}
                                onChange={(_, on) => setSetting({ ...setting, options: on ? prefs.defaults : null })} />} />}
                        {setting.options && <Options value={setting.options} change={options => setSetting({ ...setting, options })} />}
                        {repeating && <FormControlLabel label="Apply to the entire series" control={<Checkbox
                            checked={series} onChange={(_, checked) => setSeries(checked)} />} />}
                    </>}
                </Stack>
            </DialogContent>
            <DialogActions>
                <Button disabled={busy} onClick={close}>Cancel</Button>
                <Button variant="contained" type="submit" disabled={!prefs || busy}>Save</Button>
            </DialogActions>
        </form>
    </Dialog>;
}
