import { Box } from '@mui/material';
import type { RoadTip } from './useRoadTooltip';

/** The small light label shown beside the pointer. */
export function RoadTooltip({ tip }: { tip: RoadTip | null }) {
    if (!tip) return null;
    return (
        <Box role="tooltip" sx={{
            position: 'fixed', left: tip.x, top: tip.y, zIndex: 20, pointerEvents: 'none', fontSize: '0.75rem', fontWeight: 700,
            color: '#0b0c10', background: '#F4F2FF', px: 1.125, py: 0.5, borderRadius: '7px', whiteSpace: 'nowrap',
            transform: 'translate(14px, -50%)', boxShadow: '0 6px 18px rgba(0,0,0,.45)',
        }}>
            {tip.text}
        </Box>
    );
}
