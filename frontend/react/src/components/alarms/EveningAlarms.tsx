import { useEffect, useState } from 'react';
import { Alert, Box, Button, Checkbox, Chip, FormControlLabel, Stack, Switch, Typography } from '@mui/material';
import { Alarm, AlarmPreferences, alarms } from '../../services/api/alarms';
import { AppTimeField } from '../input/AppPickerFields';
import { Options } from './Options';

const days = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];

export function EveningAlarms({ prefs, change }: { prefs: AlarmPreferences; change: (v: AlarmPreferences) => void }) {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return <Stack spacing={2.5}>{(['wake', 'bedtime'] as const).map(kind => {
        const selected = prefs[`${kind}Days`];
        const options = prefs[`${kind}Options`];
        const enabled = prefs[`${kind}Enabled`];
        const title = kind === 'wake' ? 'Wake-up alarm' : 'Bedtime alarm';
        const description = kind === 'wake'
            ? 'Rings at your chosen time on synced devices.'
            : 'Uses the bedtime in Evening settings. Turn on Protect my evening to ring on nights you stay in.';
        return <Stack key={kind} spacing={1.5}>
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
                <Box sx={{ textAlign: 'left' }}>
                    <Typography variant="body1" sx={{ fontWeight: 500 }}>{title}</Typography>
                    <Typography variant="body2" color="text.secondary">{description}</Typography>
                </Box>
                <Switch
                    checked={enabled}
                    onChange={(_, on) => change({
                        ...prefs, [`${kind}Enabled`]: on, timeZone: kind === 'wake' && on ? zone : prefs.timeZone,
                    })}
                    slotProps={{ input: { 'aria-label': title } }}
                />
            </Box>
            {enabled && <Stack spacing={1.5} sx={{ pl: { xs: 0, sm: 1 } }}>
                {kind === 'wake' && <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
                    <AppTimeField label="Wake up at" value={prefs.wakeTime.slice(0, 5)} clearable={false}
                        onChange={wakeTime => change({ ...prefs, wakeTime, timeZone: zone })} />
                    <Typography variant="caption" color="text.secondary">{prefs.timeZone}</Typography>
                </Stack>}
                <Box sx={{ textAlign: 'left' }}>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.75 }}>
                        {selected.length ? 'Repeat on selected days' : 'Every day'}
                    </Typography>
                    <Stack direction="row" gap={0.75} flexWrap="wrap">
                        {days.map(day => <Chip key={day} size="small" label={day.slice(0, 3)} aria-pressed={selected.includes(day)}
                            color={selected.includes(day) ? 'primary' : 'default'}
                            variant={selected.includes(day) ? 'filled' : 'outlined'}
                            onClick={() => change({ ...prefs, [`${kind}Days`]: selected.includes(day)
                                ? selected.filter(d => d !== day) : [...selected, day] })} />)}
                    </Stack>
                </Box>
                <FormControlLabel label="Customize this alarm" control={<Checkbox size="small" checked={!!options}
                    onChange={(_, on) => change({ ...prefs, [`${kind}Options`]: on ? prefs.defaults : null })} />} />
                {options && <Stack spacing={1.5}>
                    <Options value={options} change={value => change({ ...prefs, [`${kind}Options`]: value })} />
                </Stack>}
            </Stack>}
        </Stack>;
    })}</Stack>;
}

export function UpcomingAlarms() {
    const [items, setItems] = useState<Alarm[]>([]);
    const [skipped, setSkipped] = useState<string[]>([]);
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        let active = true;
        const load = () => {
            alarms<{ alarms: Alarm[] }>('upcoming?days=7')
                .then(data => {
                    if (!active) return;
                    setItems(data.alarms);
                    setFailed(false);
                })
                .catch(() => {
                    if (active) setFailed(true);
                });
        };
        load();
        window.addEventListener('alarms-changed', load);
        return () => {
            active = false;
            window.removeEventListener('alarms-changed', load);
        };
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
    return <Box sx={{ pt: 2, borderTop: theme => `1px solid ${theme.palette.divider}` }}>
        <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1, textAlign: 'left' }}>
            Saved alarms · next seven days
        </Typography>
        {failed && <Alert severity="warning" sx={{ mb: 1 }}>Could not change this alarm.</Alert>}
        <Stack spacing={0.75} sx={{ maxHeight: 220, overflowY: 'auto' }}>
            {items.map(item => <Stack key={item.key} direction="row" alignItems="center" spacing={1.5}
                sx={{ px: 1.25, py: 0.75, borderRadius: 1.5, backgroundColor: 'action.hover' }}>
                <Box flex={1} minWidth={0} textAlign="left">
                    <Typography variant="body2" sx={{ fontWeight: 500 }} noWrap>{item.title}</Typography>
                    <Typography variant="caption" color="text.secondary">{new Date(item.at).toLocaleString()}</Typography>
                </Box>
                <Button size="small" disabled={busy} sx={{ textTransform: 'none', flexShrink: 0 }}
                    onClick={() => void skip(item.key, skipped.includes(item.key))}>
                    {skipped.includes(item.key) ? 'Undo skip' : 'Skip next'}
                </Button>
            </Stack>)}
        </Stack>
    </Box>;
}
