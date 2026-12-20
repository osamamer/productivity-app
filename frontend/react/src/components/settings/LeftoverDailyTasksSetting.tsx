import { useState, useSyncExternalStore } from 'react';
import { Box, Checkbox, Typography } from '@mui/material';
import { userService } from '../../services/api/userService';
import { invalidateResource } from '../../services/cache/resourceInvalidation';
import { getRuntimeUserPreference, subscribeToUserPreferences } from '../../services/userPreferenceStore';

type PreferenceKey = 'autoDeleteLeftoverDailyTasks' | 'recordNoForMissedTasks';
type SettingProps = { disabled: boolean; onError: (message: string) => void };

/**
 * Settings → Tasks: whether unfinished daily repeating tasks go once their day is over and, only
 * while they do, whether that counts as a No on the stats they are linked to.
 */
export function LeftoverDailyTasksSetting(props: SettingProps) {
    const deletes = usePreference('autoDeleteLeftoverDailyTasks');
    return (
        <>
            <PreferenceCheckbox
                {...props}
                preference="autoDeleteLeftoverDailyTasks"
                label="Delete missed daily tasks"
                detail="Once a day is over, remove its unfinished daily repeating tasks, older leftovers included."
            />
            {deletes && (
                <PreferenceCheckbox
                    {...props}
                    preference="recordNoForMissedTasks"
                    label="Record No for missed daily tasks"
                    detail="When a missed daily task is removed, its linked stats get a No for that day if nothing was logged. Off leaves the day empty."
                />
            )}
        </>
    );
}

function usePreference(key: PreferenceKey) {
    return useSyncExternalStore(subscribeToUserPreferences, () => getRuntimeUserPreference(key));
}

function PreferenceCheckbox({ preference, label, detail, disabled, onError }: SettingProps & {
    preference: PreferenceKey;
    label: string;
    detail: string;
}) {
    const saved = usePreference(preference);
    const [pending, setPending] = useState<boolean | null>(null);

    const change = (next: boolean) => {
        setPending(next);
        userService.updatePreferences({ [preference]: next })
            // Turning deletion on removes what is already left over before the server answers.
            .then(() => { if (preference === 'autoDeleteLeftoverDailyTasks') invalidateResource('tasks', 'task'); })
            .catch(error => {
                console.error(`Could not save the setting "${label}":`, error);
                onError('Could not save this setting.');
            })
            .finally(() => setPending(null));
    };

    return (
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, mt: 2 }}>
            <Box sx={{ textAlign: 'left' }}>
                <Typography variant="body1" sx={{ fontWeight: 500 }}>{label}</Typography>
                <Typography variant="body2" color="text.secondary">{detail}</Typography>
            </Box>
            <Checkbox
                checked={pending ?? saved}
                disabled={disabled || pending !== null}
                onChange={event => change(event.target.checked)}
                inputProps={{ 'aria-label': label }}
            />
        </Box>
    );
}
