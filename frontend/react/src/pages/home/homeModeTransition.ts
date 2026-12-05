import { useState } from 'react';
import { keyframes } from '@mui/system';
import type { SxProps, Theme } from '@mui/material';
import type { HomeMode } from './homeMode';

/** Class of the part of each Home mode that moves when the mode changes (not the floating switch). */
export const HOME_MODE_CONTENT_CLASS = 'home-mode-content';

export const HOME_MODE_ENTER_MS = 260;

// Ends at `transform: none` and fills nothing, so afterwards the content is no containing block for
// fixed or sticky descendants.
const enterFromRight = keyframes`
    from { opacity: 0; transform: translateX(24px); }
    to { opacity: 1; transform: none; }
`;

const enterFromLeft = keyframes`
    from { opacity: 0; transform: translateX(-24px); }
    to { opacity: 1; transform: none; }
`;

type Side = 'left' | 'right';

/** Leisure sits right of labor on the switch, so it comes in from the right and labor from the left. */
export function entranceSide(mode: HomeMode): Side {
    return mode === 'leisure' ? 'right' : 'left';
}

/**
 * The side the current mode's content enters from, or null until the mode changes, so the first
 * render of Home does not slide.
 */
export function useHomeModeEntrance(mode: HomeMode): Side | null {
    const [shown, setShown] = useState<{ mode: HomeMode; side: Side | null }>({ mode, side: null });
    if (shown.mode !== mode) {
        const next = { mode, side: entranceSide(mode) };
        setShown(next);
        return next.side;
    }
    return shown.side;
}

/** Styles for a `display: contents` wrapper around a Home mode: its content crossfades in from `side`. */
export function homeModeEntranceSx(side: Side | null): SxProps<Theme> {
    return {
        display: 'contents',
        [`& .${HOME_MODE_CONTENT_CLASS}`]: side ? {
            animation: `${side === 'right' ? enterFromRight : enterFromLeft} ${HOME_MODE_ENTER_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`,
            '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
        } : {},
    };
}
