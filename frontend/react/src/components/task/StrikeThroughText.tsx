import type { ReactNode } from 'react';
import { Box } from '@mui/material';
import { strikeThroughSx } from './taskCompletionMotion';

/** Inline text whose strikethrough is drawn across it when `completed` turns on. */
export function StrikeThroughText({ completed, children }: { completed: boolean; children: ReactNode }) {
    return (
        <Box component="span" data-struck={completed} sx={strikeThroughSx(completed)}>
            {children}
        </Box>
    );
}
