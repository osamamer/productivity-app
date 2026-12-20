import { FormEvent, useEffect, useState } from 'react';
import { Alert, Box, Button, Stack, Checkbox, Typography } from '@mui/material';
import NightlightOutlinedIcon from '@mui/icons-material/NightlightOutlined';
import { useEvening } from '../../hooks/useEvening';
import { eveningStore } from '../../services/cache/eveningStore';
import { eveningMinute } from '../evening/eveningClock';
import { AppTimeField } from '../input/AppPickerFields';
import { SettingsSectionCard, SettingsSectionProps } from './SettingsSectionCard';

export function EveningSection({ id, expanded, onToggle }: SettingsSectionProps) {
    const { preference } = useEvening();
    const [startsAt, setStartsAt] = useState('20:30');
    const [bedtime, setBedtime] = useState('00:00');
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState<{ severity: 'success' | 'warning'; text: string } | null>(null);
    const savedStart = preference?.startsAt.slice(0, 5);
    const savedBedtime = preference?.bedtime.slice(0, 5);

    useEffect(() => {
        if (savedStart) setStartsAt(savedStart);
        if (savedBedtime) setBedtime(savedBedtime);
    }, [savedStart, savedBedtime]);

    const bedtimeError = startsAt && bedtime && eveningMinute(bedtime) <= eveningMinute(startsAt)
        ? 'Bedtime must be after the evening starts' : '';
    const incomplete = !startsAt || !bedtime || Boolean(bedtimeError);

    const save = async (enabled: boolean, start: string, bed: string) => {
        setSaving(true);
        setMessage(null);
        try {
            await eveningStore.savePreference({
                enabled, startsAt: start, bedtime: bed,
                timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
            });
            setMessage({ severity: 'success', text: 'Evening saved.' });
        } catch (error) {
            console.error('Could not save evening settings:', error);
            setMessage({ severity: 'warning', text: 'Could not save your evening right now.' });
        } finally {
            setSaving(false);
        }
    };
    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (!incomplete) void save(true, startsAt, bedtime);
    };

    return (
        <SettingsSectionCard
            id={id}
            title="Evening"
            icon={<NightlightOutlinedIcon sx={{ fontSize: 18, color: 'text.secondary' }} />}
            expanded={expanded}
            onToggle={onToggle}
        >
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
                <Box sx={{ textAlign: 'left' }}>
                    <Typography sx={{ fontWeight: 500 }}>Protect my evening</Typography>
                    <Typography variant="body2" color="text.secondary">
                        Asks how the day was half an hour before, then puts tasks and check-ups away. Your own task and event reminders still arrive.
                    </Typography>
                </Box>
                <Checkbox
                    checked={preference?.enabled ?? false}
                    disabled={!preference || saving}
                    onChange={event => void save(event.target.checked, savedStart ?? startsAt, savedBedtime ?? bedtime)}
                    slotProps={{ input: { 'aria-label': 'Protect my evening' } }}
                />
            </Box>
            {preference?.enabled && (
                <Box component="form" onSubmit={submit} sx={{ mt: 2 }}>
                    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                        <AppTimeField label="My evening starts" value={startsAt} onChange={setStartsAt} clearable={false} />
                        <AppTimeField label="Bedtime" value={bedtime} onChange={setBedtime} clearable={false}
                                      error={Boolean(bedtimeError)} helperText={bedtimeError} />
                    </Stack>
                    <Button type="submit" variant="outlined" disabled={saving || incomplete} sx={{ mt: 2, borderRadius: 2, textTransform: 'none' }}>
                        Save evening times
                    </Button>
                </Box>
            )}
            {message && <Alert severity={message.severity} sx={{ mt: 2 }}>{message.text}</Alert>}
        </SettingsSectionCard>
    );
}
