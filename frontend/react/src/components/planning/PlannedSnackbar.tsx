import { useSyncExternalStore } from 'react';
import { Alert, Snackbar } from '@mui/material';
import EventAvailableRoundedIcon from '@mui/icons-material/EventAvailableRounded';
import { plannedNotice } from '../../services/plannedNotice';

/** Says where a planned task went, after the card that planned it has gone. */
export function PlannedSnackbar() {
    const notice = useSyncExternalStore(plannedNotice.subscribe, plannedNotice.get);
    const close = () => { if (notice) plannedNotice.dismiss(notice.id); };
    return (
        <Snackbar
            key={notice?.id}
            open={notice !== null}
            autoHideDuration={5000}
            onClose={(_, reason) => { if (reason !== 'clickaway') close(); }}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        >
            <Alert severity="success" variant="outlined" icon={<EventAvailableRoundedIcon fontSize="small" />}
                   onClose={close} sx={{ backgroundColor: 'background.paper' }}>
                {notice?.text}
            </Alert>
        </Snackbar>
    );
}
