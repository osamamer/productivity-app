import { useState } from 'react';
import { Alert, Box, Stack, Checkbox, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import CampaignOutlinedIcon from '@mui/icons-material/CampaignOutlined';
import { useEvening } from '../../hooks/useEvening';
import { useNudges } from '../../hooks/useNudges';
import { nudgeStore } from '../../services/cache/nudgeStore';
import { desktopUsage } from '../../services/desktop';
import type { NudgePreference } from '../../types/Nudge';
import { DriftAppsPicker } from './DriftAppsPicker';
import { SettingsSectionCard, SettingsSectionProps } from './SettingsSectionCard';

const LIMITS = [1, 2, 3, 4];
const KINDS: { key: 'forMe' | 'drift' | 'path' | 'postponed'; label: string; text: string }[] = [
    { key: 'forMe', label: 'Your own thing is waiting', text: 'After 15:00, if what you picked in the morning is still open.' },
    { key: 'drift', label: 'Drifting on screen', text: 'When a planned task has not started and an app you chose took the time.' },
    { key: 'path', label: 'A path is behind', text: 'Wednesday to Friday, while the week can still be saved.' },
    { key: 'postponed', label: 'A task keeps moving', text: 'After it was moved to a later day four times.' },
];

function SwitchRow({ label, text, checked, disabled, onChange }: {
    label: string; text: string; checked: boolean; disabled: boolean; onChange: (checked: boolean) => void;
}) {
    return (
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
            <Box sx={{ textAlign: 'left' }}>
                <Typography sx={{ fontWeight: 500 }}>{label}</Typography>
                <Typography variant="body2" color="text.secondary">{text}</Typography>
            </Box>
            <Checkbox checked={checked} disabled={disabled} onChange={event => onChange(event.target.checked)}
                    slotProps={{ input: { 'aria-label': label } }} />
        </Box>
    );
}

export function NudgesSection({ id, expanded, onToggle }: SettingsSectionProps) {
    const { date } = useEvening();
    const preference = useNudges(date)?.preference;
    const [saving, setSaving] = useState(false);
    const [failed, setFailed] = useState(false);

    const save = async (updates: Partial<NudgePreference>) => {
        if (!preference) return;
        setSaving(true);
        setFailed(false);
        try {
            await nudgeStore.savePreference({ ...preference, ...updates });
        } catch (error) {
            console.error('Could not save nudge settings:', error);
            setFailed(true);
        } finally {
            setSaving(false);
        }
    };
    const disabled = !preference || saving;

    return (
        <SettingsSectionCard
            id={id}
            title="Nudges"
            icon={<CampaignOutlinedIcon sx={{ fontSize: 18, color: 'text.secondary' }} />}
            expanded={expanded}
            onToggle={onToggle}
        >
            <Stack spacing={2}>
                <SwitchRow
                    label="Nudge me during the day"
                    text="Asks each morning what is just for you, then speaks up a few times a day at most. Quiet while you focus or run a timer. A nudge ignored three times in a row turns itself off."
                    checked={preference?.enabled ?? false} disabled={disabled} onChange={enabled => void save({ enabled })}
                />
                {preference?.enabled && (
                    <>
                        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2 }}>
                            <Typography sx={{ fontWeight: 500 }}>At most a day</Typography>
                            <ToggleButtonGroup exclusive size="small" value={preference.dailyLimit} disabled={disabled} aria-label="Nudges a day"
                                               onChange={(_, dailyLimit: number | null) => { if (dailyLimit) void save({ dailyLimit }); }}>
                                {LIMITS.map(limit => <ToggleButton key={limit} value={limit} sx={{ px: 1.5 }}>{limit}</ToggleButton>)}
                            </ToggleButtonGroup>
                        </Box>
                        {KINDS.filter(({ key }) => key !== 'drift' || desktopUsage).map(({ key, label, text }) => (
                            <SwitchRow key={key} label={label} text={text} checked={preference[key]} disabled={disabled}
                                       onChange={checked => void save({ [key]: checked })} />
                        ))}
                        {desktopUsage && preference.drift && <DriftAppsPicker />}
                    </>
                )}
                {failed && <Alert severity="warning">Could not save your nudges right now.</Alert>}
            </Stack>
        </SettingsSectionCard>
    );
}
