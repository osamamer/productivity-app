import { useState } from 'react';
import { Alert, Box, Button, Typography } from '@mui/material';
import WorkOutlineRoundedIcon from '@mui/icons-material/WorkOutlineRounded';
import SpaOutlinedIcon from '@mui/icons-material/SpaOutlined';
import { eveningStore } from '../../services/cache/eveningStore';
import { EveningEntry, EveningPreference } from '../../types/Evening';
import { useNow } from '../../hooks/useActivityTimer';
import { PageWrapper } from '../PageWrapper';
import type { HomeMode } from '../../pages/home/homeMode';
import { EveningPhase, timeToYourself } from './eveningClock';

interface EveningWelcomeProps {
    date: string;
    phase: EveningPhase;
    preference: EveningPreference;
    evening: EveningEntry | null;
    // Whether this is the bedtime question rather than the welcome at the start of the evening.
    landing: boolean;
    onChoose: (mode: HomeMode) => void;
    onLandingDone: () => void;
}

function welcomeText({ preference, evening, landing }: EveningWelcomeProps, now: Date): { title: string; body: string } {
    if (landing) {
        return {
            title: `You’ve had ${timeToYourself(preference, now)} to yourself`,
            body: `Your bedtime is ${preference.bedtime.slice(0, 5)}.`,
        };
    }
    if (evening?.answer === 'OUT') return { title: 'Out tonight', body: 'Everything is quiet until morning.' };
    const unwind = evening?.unwind ? ` You picked: ${evening.unwind.toLowerCase()}.` : '';
    return { title: 'This time is yours', body: `Check-ups are quiet until morning.${unwind} Where to?` };
}

/**
 * Home's first view once the evening starts, shown once: pick Leisure or Labor, which Home then
 * keeps for the evening. Near bedtime it comes back once more to ask about going to bed.
 */
export function EveningWelcome(props: EveningWelcomeProps) {
    const { date, evening, landing, onChoose, onLandingDone } = props;
    const now = useNow(true, 30_000);
    const [failed, setFailed] = useState(false);
    const { title, body } = welcomeText(props, new Date(now));

    const saveLanding = (choice: EveningEntry['landing']) => {
        setFailed(false);
        onLandingDone();
        eveningStore.save(date, { landing: choice }).catch(error => {
            console.error('Could not save the evening:', error);
            setFailed(true);
        });
    };

    return (
        <PageWrapper>
            <Box sx={{ maxWidth: 560, width: '100%', mx: 'auto', pt: 14, px: 2, textAlign: 'left' }}>
                <Typography variant="h4" component="h1" sx={{ fontWeight: 700, mb: 1 }}>{title}</Typography>
                <Typography color="text.secondary" sx={{ mb: 3 }}>{body}</Typography>
                {failed && <Alert severity="warning" sx={{ mb: 2 }}>Could not save this right now. Try again.</Alert>}
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, '& .MuiButton-root': { textTransform: 'none' } }}>
                    {landing ? (
                        <>
                            <Button variant="contained" onClick={() => saveLanding('BED')}>Heading to bed</Button>
                            <Button variant="outlined" onClick={() => saveLanding('LONGER')}>A little longer</Button>
                        </>
                    ) : (
                        <>
                            <Button variant="contained" size="large" startIcon={<SpaOutlinedIcon />} onClick={() => onChoose('leisure')}>Leisure</Button>
                            <Button variant="outlined" size="large" startIcon={<WorkOutlineRoundedIcon />} onClick={() => onChoose('labor')}>Labor</Button>
                            {evening?.answer === 'OUT' && (
                                <Button onClick={() => void eveningStore.save(date, { answer: null }).catch(error => {
                                    console.error('Could not save the evening:', error);
                                    setFailed(true);
                                })}>I’m home tonight</Button>
                            )}
                            {!evening?.answer && <Button onClick={() => eveningStore.setCheckOpen(true)}>How was today?</Button>}
                        </>
                    )}
                </Box>
            </Box>
        </PageWrapper>
    );
}
