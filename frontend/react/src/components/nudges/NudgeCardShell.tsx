import { ReactNode } from 'react';
import { Alert, Box, IconButton, Typography } from '@mui/material';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';

export function NudgeCardShell({ title, text, why, failed, onClose, closeLabel = 'Close', children }: {
    title: string;
    text?: string;
    why: string;
    failed: boolean;
    /** Shows a close button beside the title. */
    onClose?: () => void;
    closeLabel?: string;
    children: ReactNode;
}) {
    return (
        <Box sx={{ backgroundColor: 'background.paper', borderRadius: 3, px: 2.5, py: 2, mb: 3, boxShadow: '0 2px 16px rgba(0,0,0,0.06)', textAlign: 'left' }}>
            <Box sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
                <Typography sx={{ flex: 1, fontWeight: 700, overflowWrap: 'anywhere' }}>{title}</Typography>
                {onClose && (
                    <IconButton size="small" aria-label={closeLabel} title={closeLabel} onClick={onClose} sx={{ mt: -0.5, mr: -1 }}>
                        <CloseRoundedIcon fontSize="small" />
                    </IconButton>
                )}
            </Box>
            {text && <Typography sx={{ mt: 0.5 }}>{text}</Typography>}
            {failed && <Alert severity="warning" sx={{ my: 1 }}>Could not save this right now. Try again.</Alert>}
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, mt: 1.5, '& .MuiButton-root': { textTransform: 'none' } }}>
                {children}
            </Box>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>Why now: {why}</Typography>
        </Box>
    );
}
