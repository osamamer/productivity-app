import { ReactNode, useState } from 'react';
import { Alert, Box, Button, Typography } from '@mui/material';
import { Link } from 'react-router-dom';
import { eveningStore } from '../../services/cache/eveningStore';
import { EveningEntry, EveningPreference } from '../../types/Evening';
import { PageWrapper } from '../PageWrapper';
import { useNow } from '../../hooks/useActivityTimer';
import { EveningPhase, timeToYourself } from './eveningClock';
import { EveningScenery } from './EveningScenery';

interface ProtectedEveningProps {
    modeSwitch: ReactNode;
    date: string;
    phase: EveningPhase;
    preference: EveningPreference;
    evening: EveningEntry | null;
    onShowTasks: () => void;
}

function eveningText(props: ProtectedEveningProps, now: Date): { title: string; body: string } {
    const { phase, preference, evening } = props;
    if (evening?.answer === 'OUT') return { title: 'Out tonight', body: 'Everything is quiet until morning.' };
    if (evening?.landing === 'BED') return { title: 'Sleep well', body: 'Tomorrow can wait until tomorrow.' };
    if (evening?.landing === 'LONGER') return { title: 'Enjoy it', body: 'No more messages tonight. Tomorrow can start lighter.' };
    if (phase === 'landing') {
        return {
            title: `You’ve had ${timeToYourself(preference, now)} to yourself`,
            body: `Your bedtime is ${preference.bedtime.slice(0, 5)}.`,
        };
    }
    const unwind = evening?.unwind ? ` You picked: ${evening.unwind.toLowerCase()}.` : '';
    return { title: 'This time is yours', body: `Tasks are put away and check-ups are quiet until morning.${unwind}` };
}

/** Home once the evening has started: no tasks, only the evening and, near bedtime, a soft landing. */
export function ProtectedEvening(props: ProtectedEveningProps) {
    const { modeSwitch, date, phase, evening, onShowTasks } = props;
    const now = useNow(true, 30_000);
    const [failed, setFailed] = useState(false);
    const { title, body } = eveningText(props, new Date(now));
    const out = evening?.answer === 'OUT';
    const askLanding = phase === 'landing' && !out && !evening?.landing;

    const save = (updates: Partial<EveningEntry>) => {
        setFailed(false);
        eveningStore.save(date, updates).catch(error => {
            console.error('Could not save the evening:', error);
            setFailed(true);
        });
    };

    return (
        <PageWrapper flush>
            <Box sx={{
                position: 'relative', flex: 1, minHeight: 520, display: 'flex', flexDirection: 'column',
                overflow: 'hidden', color: '#fff', backgroundColor: '#3c355e',
            }}>
                <EveningScenery />
                {modeSwitch}
                <Box sx={{ position: 'relative', maxWidth: 620, px: { xs: 3, sm: 6 }, pt: 12, textAlign: 'left' }}>
                    <Typography variant="h4" component="h1" sx={{ fontWeight: 700, mb: 1.5 }}>{title}</Typography>
                    <Typography sx={{ mb: 3 }}>{body}</Typography>
                    {failed && <Alert severity="warning" sx={{ mb: 2 }}>Could not save this right now. Try again.</Alert>}
                    <Box sx={{
                        display: 'flex', flexWrap: 'wrap', gap: 1.5,
                        '& .MuiButton-root': { textTransform: 'none' },
                        '& .MuiButton-contained': { color: '#1a1a2e', backgroundColor: '#fff', '&:hover': { backgroundColor: '#e9e5f7' } },
                        '& .MuiButton-text': { color: '#fff' },
                    }}>
                        {askLanding && <Button variant="contained" onClick={() => save({ landing: 'BED' })}>Heading to bed</Button>}
                        {askLanding && <Button variant="contained" onClick={() => save({ landing: 'LONGER' })}>A little longer</Button>}
                        {out && <Button variant="contained" onClick={() => save({ answer: null })}>I’m home tonight</Button>}
                        {!evening?.answer && (
                            <Button variant={askLanding ? 'text' : 'contained'} onClick={() => eveningStore.setCheckOpen(true)}>How was today?</Button>
                        )}
                        {evening?.unwind === 'Meditate' && !evening.landing && (
                            <Button variant="contained" component={Link} to="/meditation">Meditate</Button>
                        )}
                        {evening?.answer && <Button onClick={() => eveningStore.setCheckOpen(true)}>Change my answer</Button>}
                        <Button onClick={onShowTasks}>Show my tasks</Button>
                    </Box>
                </Box>
            </Box>
        </PageWrapper>
    );
}
