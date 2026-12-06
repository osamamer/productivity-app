import { useSyncExternalStore } from 'react';
import { Alert, CircularProgress, Snackbar } from '@mui/material';
import { backgroundWork } from '../../services/backgroundWork';

/** The small loading message for saves that go on after their dialog closed, or their error. */
export function BackgroundWorkSnackbar() {
    const state = useSyncExternalStore(backgroundWork.subscribe, backgroundWork.get);
    const close = () => { if (state.status !== 'idle') backgroundWork.dismiss(state.id); };
    return (
        <Snackbar
            key={state.status === 'idle' ? 'idle' : `${state.status}-${state.id}`}
            open={state.status !== 'idle'}
            autoHideDuration={state.status === 'failed' ? 8000 : null}
            onClose={(_, reason) => { if (reason !== 'clickaway' && state.status === 'failed') close(); }}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        >
            {state.status === 'failed' ? (
                <Alert severity="error" variant="filled" onClose={close}>{state.message}</Alert>
            ) : (
                <Alert severity="info" variant="outlined" icon={<CircularProgress size={16} />}
                       sx={{ backgroundColor: 'background.paper', alignItems: 'center' }}>
                    {state.status === 'running' ? state.label : ''}
                </Alert>
            )}
        </Snackbar>
    );
}
