import { keyframes } from '@mui/system';

export const STRIKE_DURATION_MS = 320;

export const checkPop = keyframes`
    0% { transform: scale(0.7); }
    55% { transform: scale(1.18); }
    100% { transform: scale(1); }
`;

export const checkDraw = keyframes`
    from { stroke-dashoffset: 1; }
    to { stroke-dashoffset: 0; }
`;

/**
 * A strikethrough drawn as a background, since `text-decoration` cannot be drawn across the words. On an inline
 * element that wraps, the line runs on from one text line to the next.
 */
export function strikeThroughSx(completed: boolean, color = 'currentColor') {
    return {
        backgroundImage: `linear-gradient(${color}, ${color})`,
        backgroundRepeat: 'no-repeat',
        backgroundPosition: '0 54%',
        backgroundSize: completed ? '100% 1.5px' : '0% 1.5px',
        transition: `background-size ${STRIKE_DURATION_MS}ms cubic-bezier(0.4, 0, 0.2, 1)`,
        '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
    };
}
