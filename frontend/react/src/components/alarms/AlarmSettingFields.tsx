import { Checkbox, FormControlLabel, Stack, TextField, ToggleButton, ToggleButtonGroup } from '@mui/material';
import AlarmRoundedIcon from '@mui/icons-material/AlarmRounded';
import NotificationsNoneRoundedIcon from '@mui/icons-material/NotificationsNoneRounded';
import type { AlarmPreferences, AlarmSetting } from '../../services/api/alarms';
import { Options } from './Options';

/** Whether a reminder shows a notification or rings; the sound and snooze settings show as soon as it can ring. */
export function AlarmSettingFields({ value, prefs, disabled = false, onChange }: {
    value: AlarmSetting;
    prefs: AlarmPreferences;
    disabled?: boolean;
    onChange: (setting: AlarmSetting) => void;
}) {
    const rings = value.kind === 'ALARM' || value.escalateAfterMinutes !== null;
    return (
        <Stack spacing={1}>
            <ToggleButtonGroup
                exclusive
                fullWidth
                size="small"
                aria-label="Remind me with"
                disabled={disabled}
                value={value.kind}
                onChange={(_event, kind: AlarmSetting['kind'] | null) => {
                    if (kind) onChange({ kind, escalateAfterMinutes: null, options: kind === 'ALARM' ? value.options : null });
                }}
                sx={{ '& .MuiToggleButton-root': { textTransform: 'none', py: 0.5, gap: 0.75 }, '& svg': { fontSize: 18 } }}
            >
                <ToggleButton value="NOTIFICATION"><NotificationsNoneRoundedIcon />Notification</ToggleButton>
                <ToggleButton value="ALARM"><AlarmRoundedIcon />Alarm</ToggleButton>
            </ToggleButtonGroup>
            {value.kind === 'NOTIFICATION' && (
                <FormControlLabel
                    label="Ring if unopened"
                    disabled={disabled}
                    slotProps={{ typography: { variant: 'body2' } }}
                    control={<Checkbox
                        size="small"
                        checked={value.escalateAfterMinutes !== null}
                        onChange={(_event, on) => onChange({
                            ...value, escalateAfterMinutes: on ? prefs.escalateAfterMinutes : null, options: null,
                        })}
                    />}
                />
            )}
            {value.escalateAfterMinutes !== null && (
                <TextField
                    type="number"
                    size="small"
                    required
                    label="Ring after (minutes)"
                    slotProps={{ htmlInput: { min: 1, max: 240 } }}
                    value={value.escalateAfterMinutes || ''}
                    onChange={event => onChange({ ...value, escalateAfterMinutes: Number(event.target.value) })}
                />
            )}
            {rings && (
                <Stack spacing={1.5} sx={{ pt: 0.5 }}>
                    <Options value={value.options ?? prefs.defaults} change={options => onChange({ ...value, options })} />
                </Stack>
            )}
        </Stack>
    );
}
