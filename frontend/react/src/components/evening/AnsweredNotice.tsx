import { Box, Button, Typography } from '@mui/material';
import { eveningStore } from '../../services/cache/eveningStore';
import { EveningAnswer } from '../../types/Evening';

const SUMMARY: Record<EveningAnswer, string> = {
    GOOD: 'You closed the day: good.',
    STRESSFUL: 'You closed the day: stressful.',
    MISSED: 'You closed the day: didn’t get to what you wanted.',
    OUT: 'You’re out tonight, so the evening stays quiet.',
};

/** On the labor side of Home once the day-end question is answered, so the answer can be changed. */
export function AnsweredNotice({ answer }: { answer: EveningAnswer }) {
    return (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', columnGap: 1, mb: 2 }}>
            <Typography variant="body2" color="text.secondary">{SUMMARY[answer]}</Typography>
            <Button size="small" onClick={() => eveningStore.setCheckOpen(true)} sx={{ textTransform: 'none' }}>Change my answer</Button>
        </Box>
    );
}
