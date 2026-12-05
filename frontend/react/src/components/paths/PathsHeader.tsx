import AddRoundedIcon from '@mui/icons-material/AddRounded';
import { Box, Button, Typography } from '@mui/material';
import type { PathRoad } from '../../types/Path';
import { onPaceCount } from './pathsSummary';
import { REINFORCE_GOOD } from './roadStyle';

interface Props {
    roads: PathRoad[];
    onCreate: () => void;
}

export function PathsHeader({ roads, onCreate }: Props) {
    const { onPace, active } = onPaceCount(roads);
    return (
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, mb: 1 }}>
            <Box sx={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '0 12px', minWidth: 0 }}>
                <Typography component="h1" variant="h5" fontWeight={750} sx={{ letterSpacing: '-0.03em' }}>Paths</Typography>
                <Typography variant="body2" color="text.secondary">
                    <Box component="span" sx={{ color: REINFORCE_GOOD, fontWeight: 650 }}>{onPace} of {active}</Box> on pace this week
                </Typography>
            </Box>
            <Button variant="contained" size="small" startIcon={<AddRoundedIcon />} onClick={onCreate} sx={{ textTransform: 'none', fontWeight: 700, flexShrink: 0 }}>
                New path
            </Button>
        </Box>
    );
}
