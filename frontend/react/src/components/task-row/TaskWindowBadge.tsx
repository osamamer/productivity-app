import { Box, Typography } from '@mui/material';
import { format } from 'date-fns';
import { windowDaysLeft, windowLength, type WindowedTask } from '../../../../shared/taskWindow.ts';
import { windowBadgeText } from './taskWindowText';

const MAX_SQUARES = 7;

/**
 * A ranged task's window on its row: one square per day, filled for the days already gone, and when it ends.
 * Long windows show only the words.
 */
export function TaskWindowBadge({ task, todayKey = format(new Date(), 'yyyy-MM-dd') }: { task: WindowedTask; todayKey?: string }) {
    const text = windowBadgeText(task, todayKey);
    if (!text) return null;
    const length = windowLength(task);
    const gone = length - windowDaysLeft(task, todayKey);
    return (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexShrink: 0, mx: 1 }} aria-label={`Any day ${text}`}>
            {length <= MAX_SQUARES && (
                <Box sx={{ display: 'flex', gap: '2px' }} aria-hidden>
                    {Array.from({ length }, (_, day) => (
                        <Box
                            key={day}
                            sx={{
                                width: 7,
                                height: 7,
                                borderRadius: '2px',
                                border: 1,
                                borderColor: 'primary.main',
                                bgcolor: day < gone ? 'primary.main' : 'transparent',
                            }}
                        />
                    ))}
                </Box>
            )}
            <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>{text}</Typography>
        </Box>
    );
}
