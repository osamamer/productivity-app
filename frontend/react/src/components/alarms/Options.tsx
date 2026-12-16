import { Checkbox, FormControlLabel, MenuItem, Stack, TextField } from '@mui/material';
import type { RingOptions } from '../../services/api/alarms';

export function Options({ value, change }: { value: RingOptions; change: (options: RingOptions) => void }) {
    const fields = [
        ['volume', 'Volume (%)', 0, 100], ['riseSeconds', 'Fade in (seconds)', 0, 300],
        ['snoozeMinutes', 'Snooze (minutes)', 1, 60], ['maxSnoozes', 'Maximum snoozes', 0, 10],
    ] as const;
    return <>
        <TextField select size="small" fullWidth label="Sound" value={value.sound}
            onChange={e => change({ ...value, sound: e.target.value as RingOptions['sound'] })}>
            {['Chime', 'Beacon', 'Pulse', 'Dawn'].map(name =>
                <MenuItem key={name} value={name.toUpperCase()}>{name}</MenuItem>)}
        </TextField>
        <Stack direction="row" useFlexGap flexWrap="wrap" gap={1.5}>
            {fields.map(([key, label, min, max]) => <TextField key={key} required size="small" type="number" label={label}
                sx={{ flex: '1 1 150px' }} slotProps={{ htmlInput: { min, max } }} value={value[key] ?? ''}
                onChange={e => change({ ...value, [key]: e.target.value === '' ? null : Number(e.target.value) })} />)}
        </Stack>
        <Stack spacing={0.25}>
            <FormControlLabel label="Vibrate on Android" control={<Checkbox size="small" checked={value.vibrate}
                onChange={(_, vibrate) => change({ ...value, vibrate })} />} />
            <FormControlLabel label="Type a phrase to dismiss" control={<Checkbox size="small" checked={value.challenge === 'PHRASE'}
                onChange={(_, checked) => change({ ...value, challenge: checked ? 'PHRASE' : 'NONE' })} />} />
        </Stack>
    </>;
}
