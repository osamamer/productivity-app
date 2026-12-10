import { useState, useSyncExternalStore } from 'react';
import { Box, Switch, Typography } from '@mui/material';
import { userService } from '../../services/api/userService';
import { invalidateResource } from '../../services/cache/resourceInvalidation';
import { getRuntimeUserPreference, subscribeToUserPreferences } from '../../services/userPreferenceStore';

const LABEL = 'Delete missed daily tasks';

/** Settings → Tasks: whether unfinished daily repeating tasks go once their day is over. */
export function LeftoverDailyTasksSetting({ disabled, onError }: { disabled: boolean; onError: (message: string) => void }) {
    const saved = useSyncExternalStore(
        subscribeToUserPreferences,
        () => getRuntimeUserPreference('autoDeleteLeftoverDailyTasks'),
    );
    const [pending, setPending] = useState<boolean | null>(null);

    const change = (next: boolean) => {
        setPending(next);
        userService.updatePreferences({ autoDeleteLeftoverDailyTasks: next })
            // The server removes what is already left over before it answers.
            .then(() => invalidateResource('tasks', 'task'))
            .catch(error => {
                console.error('Could not save the missed daily tasks setting:', error);
                onError('Could not save this setting.');
            })
            .finally(() => setPending(null));
    };

    return (
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, mt: 2 }}>
            <Box sx={{ textAlign: 'left' }}>
                <Typography variant="body1" sx={{ fontWeight: 500 }}>{LABEL}</Typography>
                <Typography variant="body2" color="text.secondary">
                    Once a day is over, remove its unfinished daily repeating tasks, older leftovers included. A linked stat records No for a day with nothing logged.
                </Typography>
            </Box>
            <Switch
                checked={pending ?? saved}
                disabled={disabled || pending !== null}
                onChange={event => change(event.target.checked)}
                inputProps={{ 'aria-label': LABEL }}
            />
        </Box>
    );
}
