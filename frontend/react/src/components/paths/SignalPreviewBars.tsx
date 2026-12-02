import { Box, Typography } from '@mui/material';
import type { WeekStrength } from '../../types/Path';
import { shortDate } from './milestoneText';
import { StrengthBars } from './StrengthBars';

/** How the signal would have scored recent weeks, drawn in the path's colour like the road. */
export function SignalPreviewBars({ weeks, color }: { weeks: WeekStrength[]; color: string }) {
    return (
        <Box>
            <Typography variant="caption" color="text.secondary">Recent weeks with this signal</Typography>
            <Box sx={{ mt: 0.5 }}>
                <StrengthBars color={color} label="Recent weeks" bars={weeks.map(week => ({
                    key: week.weekStart,
                    label: `Week of ${shortDate(week.weekStart)}: ${Math.round(week.strength * 100)}%`,
                    strength: week.strength,
                }))} />
            </Box>
        </Box>
    );
}
