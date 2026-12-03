import { useState } from 'react';
import { Box, Paper, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import TimerOutlinedIcon from '@mui/icons-material/TimerOutlined';
import type { CountdownDisplay } from '../../services/desktop';
import { BoundarySectionHeader } from './BoundarySection';
import { sectionPaperSx } from './boundaryStyles';

interface CountdownDisplaySectionProps {
    display: CountdownDisplay;
    // False for desktop builds that still show time left in windows of their own.
    homeCounters: boolean;
    setDisplay: (display: CountdownDisplay) => Promise<void>;
    onChanged: (message: string) => void;
    onError: (message: string) => void;
}

const CHANGED: Record<CountdownDisplay, string> = {
    home: 'Time left now shows on Home only.',
    window: 'Time left now shows in a small window.',
    notification: 'Time left now also shows as notifications.',
};

/** Whether time left also comes as system notifications. Needs no password. */
export function CountdownDisplaySection({ display, homeCounters, setDisplay, onChanged, onError }: CountdownDisplaySectionProps) {
    const [busy, setBusy] = useState(false);
    const quiet: CountdownDisplay = homeCounters ? 'home' : 'window';
    const value = display === 'notification' ? 'notification' : quiet;

    const choose = async (next: CountdownDisplay | null) => {
        if (!next || next === value) return;
        setBusy(true);
        try {
            await setDisplay(next);
            onChanged(CHANGED[next]);
        } catch (error) {
            onError(error instanceof Error ? error.message : String(error));
        } finally {
            setBusy(false);
        }
    };

    return (
        <Paper elevation={0} sx={sectionPaperSx}>
            <BoundarySectionHeader
                Icon={TimerOutlinedIcon}
                title="Time left"
                description="How Claritard shows the time left before an app or Firefox closes."
            />
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                <ToggleButtonGroup
                    exclusive
                    size="small"
                    value={value}
                    disabled={busy}
                    onChange={(_, next: CountdownDisplay | null) => void choose(next)}
                    aria-label="Show time left"
                >
                    <ToggleButton value={quiet} sx={{ textTransform: 'none', px: 2 }}>
                        {homeCounters ? 'On Home' : 'Small window'}
                    </ToggleButton>
                    <ToggleButton value="notification" sx={{ textTransform: 'none', px: 2 }}>
                        {homeCounters ? 'On Home and notifications' : 'Notifications'}
                    </ToggleButton>
                </ToggleButtonGroup>
                <Typography variant="caption" color="text.secondary">
                    {value === 'window' && 'A small window stays on top and counts down.'}
                    {value === 'home' && 'Counters sit in the bottom-left corner of Home. Reminders still come a minute and ten seconds before.'}
                    {value === 'notification' && (homeCounters
                        ? 'Counters sit in the bottom-left corner of Home, and one notification says when it closes.'
                        : 'One notification says when it closes, then reminders a minute and ten seconds before.')}
                </Typography>
            </Box>
        </Paper>
    );
}
