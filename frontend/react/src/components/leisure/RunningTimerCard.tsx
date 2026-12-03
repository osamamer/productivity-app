import { Box, Typography } from '@mui/material';
import { alpha } from '@mui/material/styles';
import { ActivitySession } from '../../types/ActivitySession';
import { activityIcon } from './activityIcon';
import { LeisureTimerPanel } from './LeisureTimerPanel';
import { TimerClock } from './timerClock';

/** The running timer, on top of the leisure home: what runs, its clock, pause and stop. */
export function RunningTimerCard({ session, color, clock, onStopped }: {
    session: ActivitySession;
    color: string;
    clock: TimerClock;
    onStopped: (elapsedMs: number) => void;
}) {
    const { Icon } = activityIcon(session.title);
    return (
        <Box sx={theme => ({
            display: 'flex', alignItems: 'center', gap: 2, p: 2.5, mb: 3, borderRadius: 4, textAlign: 'left',
            border: `1px solid ${alpha(color, 0.35)}`,
            background: `linear-gradient(120deg, ${alpha(color, theme.palette.mode === 'dark' ? 0.3 : 0.18)}, ${alpha(color, 0.04)})`,
        })}>
            <Box sx={{
                flexShrink: 0, width: 64, height: 64, borderRadius: '30%', display: 'grid', placeItems: 'center',
                backgroundColor: color, color: '#fff', boxShadow: `0 6px 14px ${alpha(color, 0.35)}`,
            }}>
                <Icon sx={{ fontSize: 36 }} />
            </Box>
            <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography sx={{ fontWeight: 700, fontSize: '1.15rem', mb: 0.5, overflowWrap: 'anywhere' }}>{session.title}</Typography>
                <LeisureTimerPanel session={session} clock={clock} onStopped={onStopped} />
            </Box>
        </Box>
    );
}
