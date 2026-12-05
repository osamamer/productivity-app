import { Box } from '@mui/material';
import { keyframes } from '@mui/system';
import { Outlet, useLocation } from 'react-router-dom';
import { useUser } from '../hooks/useUser';
import { pageTransitionKey } from './pageTransitionKey';

const pageEnter = keyframes`
    from {
        opacity: 0;
        transform: translate3d(0, 8px, 0);
    }
    to {
        opacity: 1;
        transform: none;
    }
`;

/** Replays the page entrance for a new page (not a new tab or day) and once auth loading resolves. */
export function PageTransition() {
    const location = useLocation();
    const { loading } = useUser();

    return (
        <Box
            key={`${pageTransitionKey(location.pathname)}-${loading ? 'loading' : 'ready'}`}
            sx={{
                minHeight: '100%',
                display: 'flex',
                flexDirection: 'column',
                // Not `both`: a transform animation still filling after it ends makes this box the
                // containing block of fixed descendants, so page snackbars would sit at the bottom of
                // the whole page instead of the window.
                animation: `${pageEnter} 220ms cubic-bezier(0.22, 1, 0.36, 1) backwards`,
                '@media (prefers-reduced-motion: reduce)': {
                    animation: 'none',
                },
            }}
        >
            <Outlet />
        </Box>
    );
}
