import { useEffect, useRef, useState } from 'react';
import { Box, Typography } from '@mui/material';
import { AppTimeField } from '../input/AppPickerFields';
import { useDefaultTaskTime } from '../../hooks/useDefaultTaskTime';
import { userService } from '../../services/api/userService';

const SAVE_DELAY_MS = 600;

/** Settings → Tasks: the time a task gets when it is given a day but no time. */
export function DefaultTaskTimeSetting({ disabled, onError }: { disabled: boolean; onError: (message: string) => void }) {
    const saved = useDefaultTaskTime();
    const [value, setValue] = useState(saved);
    const timer = useRef<number | null>(null);

    useEffect(() => setValue(saved), [saved]);
    useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); }, []);

    const change = (next: string) => {
        setValue(next);
        if (timer.current !== null) window.clearTimeout(timer.current);
        if (!/^\d{2}:\d{2}$/.test(next) || next === saved) return;
        // Typing a time passes through partial values; only the one left standing is saved.
        timer.current = window.setTimeout(() => {
            userService.updatePreferences({ defaultTaskTime: next }).catch(error => {
                console.error('Could not save the default task time:', error);
                setValue(saved);
                onError('Could not save the default task time.');
            });
        }, SAVE_DELAY_MS);
    };

    return (
        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 2, mt: 2 }}>
            <Box sx={{ textAlign: 'left' }}>
                <Typography variant="body1" sx={{ fontWeight: 500 }}>Default task time</Typography>
                <Typography variant="body2" color="text.secondary">
                    The time a task gets when you give it a day but no time, such as “Plan it for tomorrow”.
                </Typography>
            </Box>
            <Box sx={{ width: 142, flexShrink: 0 }}>
                <AppTimeField label="Time" value={value} onChange={change} clearable={false} disabled={disabled} />
            </Box>
        </Box>
    );
}
