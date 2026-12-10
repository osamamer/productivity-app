import { Button, Stack, Typography } from '@mui/material';

/** Confirms a repeating item's new reminder by asking what it is for. */
export function ReminderScopeButtons({ deleting, onChoose }: {
    deleting: boolean;
    onChoose: (wholeSeries: boolean) => void;
}) {
    return (
        <Stack spacing={0.75} sx={{ mt: 1.25 }}>
            <Typography variant="caption" color="text.secondary">
                {deleting ? 'Delete the reminder for' : 'Change the reminder for'}
            </Typography>
            <Stack direction="row" spacing={1}>
                <Button size="small" variant="outlined" fullWidth onClick={() => onChoose(false)}>
                    This occurrence
                </Button>
                <Button size="small" variant="contained" fullWidth onClick={() => onChoose(true)}>
                    All occurrences
                </Button>
            </Stack>
        </Stack>
    );
}
