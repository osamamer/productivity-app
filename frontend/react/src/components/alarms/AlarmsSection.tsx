import { FormEvent, useEffect, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Stack, TextField, Typography } from '@mui/material';
import AlarmOutlinedIcon from '@mui/icons-material/AlarmOutlined';
import { AlarmPreferences, alarms } from '../../services/api/alarms';
import { SettingsSectionCard, SettingsSectionProps } from '../settings/SettingsSectionCard';
import { EveningAlarms, UpcomingAlarms } from './EveningAlarms';
import { Options } from './Options';

export function AlarmsSection({ id, expanded, onToggle }: SettingsSectionProps) {
    const [prefs, setPrefs] = useState<AlarmPreferences>();
    const [saving, setSaving] = useState(false);
    const [loading, setLoading] = useState(true);
    const [message, setMessage] = useState<{ severity: 'success' | 'warning'; text: string } | null>(null);

    useEffect(() => {
        let active = true;
        alarms<AlarmPreferences>('preferences')
            .then(preferences => {
                if (active) setPrefs(preferences);
            })
            .catch(() => {
                if (active) setMessage({ severity: 'warning', text: 'Could not load alarm settings right now.' });
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => { active = false; };
    }, []);

    function handleChange(next: AlarmPreferences) {
        setPrefs(next);
        if (message?.severity === 'success') setMessage(null);
    }

    async function handleSubmit(event: FormEvent) {
        event.preventDefault();
        if (!prefs || saving) return;
        setSaving(true);
        setMessage(null);
        try {
            await alarms('preferences', prefs);
            setMessage({ severity: 'success', text: 'Alarm settings saved.' });
        } catch {
            setMessage({ severity: 'warning', text: 'Could not save alarm settings. Check the values and try again.' });
        } finally {
            setSaving(false);
        }
    }

    return (
        <SettingsSectionCard
            id={id}
            title="Alarms"
            icon={<AlarmOutlinedIcon sx={{ fontSize: 18, color: 'text.secondary' }} />}
            expanded={expanded}
            onToggle={onToggle}
        >
            <Stack spacing={2.5} component="form" onSubmit={event => void handleSubmit(event)}>
                <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'left' }}>
                    Alarms ring on synced Android and desktop devices. Browsers stay silent.
                </Typography>

                {loading && (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, py: 1 }}>
                        <CircularProgress size={18} />
                        <Typography variant="body2" color="text.secondary">Loading alarm settings…</Typography>
                    </Box>
                )}

                {prefs && (
                    <>
                        <EveningAlarms prefs={prefs} change={handleChange} />
                        <UpcomingAlarms />

                        <Box sx={{ pt: 2, borderTop: theme => `1px solid ${theme.palette.divider}` }}>
                            <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1.5, textAlign: 'left' }}>
                                Default alarm options
                            </Typography>
                            <Stack spacing={2}>
                                <Options value={prefs.defaults} change={defaults => handleChange({ ...prefs, defaults })} />
                                <TextField
                                    size="small"
                                    label="Default escalation delay (minutes)"
                                    type="number"
                                    required
                                    slotProps={{ htmlInput: { min: 1, max: 240 } }}
                                    value={prefs.escalateAfterMinutes || ''}
                                    onChange={e => handleChange({ ...prefs, escalateAfterMinutes: Number(e.target.value) })}
                                    sx={{ maxWidth: 280 }}
                                />
                            </Stack>
                        </Box>

                        <Box sx={{ display: 'flex', justifyContent: 'flex-start' }}>
                            <Button
                                type="submit"
                                variant="outlined"
                                disabled={saving}
                                sx={{ borderRadius: 2, textTransform: 'none' }}
                                startIcon={saving ? <CircularProgress size={16} color="inherit" /> : undefined}
                            >
                                {saving ? 'Saving…' : 'Save alarm settings'}
                            </Button>
                        </Box>
                    </>
                )}

                {message && (
                    <Alert severity={message.severity} onClose={() => setMessage(null)}>
                        {message.text}
                    </Alert>
                )}
            </Stack>
        </SettingsSectionCard>
    );
}
