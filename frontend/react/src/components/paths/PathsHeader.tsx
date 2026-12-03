import AddRoundedIcon from '@mui/icons-material/AddRounded';
import { Box, Button, Typography } from '@mui/material';
import type { PathRoad } from '../../types/Path';
import { currentWeek, onPaceCount } from './pathsSummary';
import { REINFORCE_GOOD, reinforcementColor } from './roadStyle';

interface Props {
    roads: PathRoad[];
    onCreate: () => void;
}

export function PathsHeader({ roads, onCreate }: Props) {
    const { onPace, active } = onPaceCount(roads);
    return (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px 24px', mb: 1.75 }}>
            <Box sx={{ minWidth: 0 }}>
                <Typography component="h1" variant="h4" fontWeight={750} sx={{ letterSpacing: '-0.03em' }}>
                    This week, <Box component="span" sx={{ color: REINFORCE_GOOD }}>{onPace} of {active} paths</Box> {active === 1 ? 'is' : 'are'} on pace.
                </Typography>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: '8px 18px', mt: 0.5 }}>
                    {roads.map(road => {
                        const color = reinforcementColor(currentWeek(road)?.strength ?? 0);
                        return (
                            <Box key={road.path.id} component="span" sx={{
                                display: 'inline-flex', alignItems: 'center', gap: 0.75, fontSize: '0.8125rem', color: 'text.secondary',
                                opacity: road.path.paused ? 0.5 : 1,
                            }}>
                                <Box component="i" sx={{
                                    width: 10, height: 10, borderRadius: '50%', bgcolor: color ?? 'divider',
                                    boxShadow: color ? `0 0 0 3px ${color}38` : 'none',
                                }} />
                                {road.path.name}
                            </Box>
                        );
                    })}
                </Box>
            </Box>
            <Button variant="contained" size="small" startIcon={<AddRoundedIcon />} onClick={onCreate} sx={{ textTransform: 'none', fontWeight: 700 }}>
                New path
            </Button>
        </Box>
    );
}
