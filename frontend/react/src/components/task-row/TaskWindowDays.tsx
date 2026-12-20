import { Box } from '@mui/material';

const HEIGHT = 3;
const MARK_RISE = 2;

/**
 * Shows how far into its range a ranged task's calendar day is: a bar along the bottom of the entry,
 * filled up to a small mark at this day. It takes the colour of the entry's left edge
 * (`--task-edge-color`) and meets it at the corner, so the two read as one line. The entry must be
 * positioned, clip its overflow and have no bottom border.
 */
export function TaskWindowDays({ day, length }: { day: number; length: number }) {
    const color = 'var(--task-edge-color, currentColor)';
    return (
        <Box
            component="span"
            role="img"
            aria-label={`Day ${day} of ${length}`}
            sx={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: HEIGHT, bgcolor: 'divider' }}
        >
            <Box component="span" sx={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${(day / length) * 100}%`, bgcolor: color }}>
                <Box component="span" sx={{ position: 'absolute', right: 0, top: -MARK_RISE, bottom: 0, width: 3, borderRadius: '1.5px 1.5px 0 0', bgcolor: color }} />
            </Box>
        </Box>
    );
}
