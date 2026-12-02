import { Box, Portal } from '@mui/material';
import { useSyncExternalStore } from 'react';
import type { RoadTooltipControl } from './useRoadTooltip';

/**
 * The small light label shown beside the pointer. Drawn in the body: inside the page, the entrance
 * animation's transform would make `position: fixed` relative to the page instead of the window.
 */
export function RoadTooltip({ control }: { control: RoadTooltipControl }) {
    const tip = useSyncExternalStore(control.subscribe, control.current);
    if (!tip) return null;
    return (
        <Portal>
            <Box role="tooltip" style={{ transform: `translate(${tip.x + 14}px, ${tip.y}px) translateY(-50%)` }} sx={{
                position: 'fixed', left: 0, top: 0, zIndex: 'tooltip', pointerEvents: 'none', fontSize: '0.75rem', fontWeight: 700,
                color: '#0b0c10', background: '#F4F2FF', px: 1.125, py: 0.5, borderRadius: '7px', whiteSpace: 'nowrap',
                boxShadow: '0 6px 18px rgba(0,0,0,.45)',
            }}>
                {tip.text}
            </Box>
        </Portal>
    );
}
