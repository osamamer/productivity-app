import { MouseEvent } from 'react';
import { Box, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { StatRecurrenceDay } from '../../types/Stats';
import {
    editableStatScheduleDays, isStatScheduleDayAvailable, STAT_RECURRENCE_DAYS, visibleStatScheduleDays,
} from './statRecurringTaskUtils';

type Props = {
    daysOfWeek: StatRecurrenceDay[];
    pastDaysOfWeek?: StatRecurrenceDay[];
    timeOfDay: string;
    weekStartDate: string;
    keepRepeating?: boolean;
    disabled?: boolean;
    ariaLabel?: string;
    onChange: (daysOfWeek: StatRecurrenceDay[]) => void;
};

export function StatWeekDaysPicker({
    daysOfWeek,
    pastDaysOfWeek = [],
    timeOfDay,
    weekStartDate,
    keepRepeating = false,
    disabled = false,
    ariaLabel = 'Days each week',
    onChange,
}: Props) {
    const displayedDays = visibleStatScheduleDays(daysOfWeek, pastDaysOfWeek, keepRepeating);
    const hasLockedPastPlanned = !keepRepeating && pastDaysOfWeek.some(
        day => !isStatScheduleDayAvailable(day, timeOfDay, weekStartDate),
    );

    const handleChange = (_event: MouseEvent<HTMLElement>, selectedDays: StatRecurrenceDay[]) => {
        onChange(editableStatScheduleDays(selectedDays, timeOfDay, weekStartDate, keepRepeating));
    };

    return (
        <Box>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 0.75 }}>
                Days each week
            </Typography>
            <ToggleButtonGroup
                value={displayedDays}
                onChange={handleChange}
                aria-label={ariaLabel}
                disabled={disabled}
                fullWidth
                size="small"
            >
                {STAT_RECURRENCE_DAYS.map(day => {
                    const available = keepRepeating
                        || isStatScheduleDayAvailable(day.value, timeOfDay, weekStartDate);
                    const pastPlanned = !keepRepeating && pastDaysOfWeek.includes(day.value);
                    return (
                        <ToggleButton
                            key={day.value}
                            value={day.value}
                            aria-label={day.value}
                            title={pastPlanned && !available ? 'Planned (past)' : undefined}
                            disabled={disabled || !available}
                            sx={theme => ({
                                '&.Mui-selected.Mui-disabled': {
                                    backgroundColor: alpha(
                                        theme.palette.primary.main,
                                        theme.palette.mode === 'dark' ? 0.28 : 0.16,
                                    ),
                                    color: alpha(theme.palette.primary.main, theme.palette.mode === 'dark' ? 0.9 : 0.85),
                                    borderColor: alpha(theme.palette.primary.main, 0.35),
                                    fontWeight: 600,
                                },
                            })}
                        >
                            {day.label}
                        </ToggleButton>
                    );
                })}
            </ToggleButtonGroup>
            {hasLockedPastPlanned && (
                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
                    Highlighted past days show what was already planned.
                </Typography>
            )}
        </Box>
    );
}
