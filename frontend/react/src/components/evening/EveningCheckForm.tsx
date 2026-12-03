import { FormEvent, useRef, useState } from 'react';
import { Alert, Box, Button, Chip, Stack, TextField, Typography } from '@mui/material';
import { addDays, format, parseISO } from 'date-fns';
import { useGlobalTasks } from '../../hooks/useGlobalTasks';
import { useFieldErrors } from '../../hooks/useFieldErrors';
import { taskService } from '../../services/api/taskService';
import { useDefaultTaskTime } from '../../hooks/useDefaultTaskTime';
import { plannedForTomorrowText, plannedNotice } from '../../services/plannedNotice';
import { activityTimerStore } from '../../services/cache/activityTimerStore';
import { eveningStore } from '../../services/cache/eveningStore';
import { EveningAnswer, EveningEntry, OneThingPlan } from '../../types/Evening';
import { AppTimeField } from '../input/AppPickerFields';

const ANSWERS: { answer: EveningAnswer; label: string }[] = [
    { answer: 'GOOD', label: 'Good' },
    { answer: 'STRESSFUL', label: 'Stressful' },
    { answer: 'MISSED', label: 'Didn’t get to what I wanted' },
    { answer: 'OUT', label: 'I’m out tonight' },
];
const UNWIND_OPTIONS = ['Meditate', 'A walk', 'Music', 'Nothing at all'];
const SMALL_WIN_MINUTES = 20;

type Save = (updates: Partial<EveningEntry>, before?: () => Promise<void>) => Promise<void>;

function StressfulStep({ evening, saving, save }: { evening: EveningEntry | null; saving: boolean; save: Save }) {
    const [note, setNote] = useState(evening?.parkedNote ?? '');
    const [unwind, setUnwind] = useState(evening?.unwind ?? null);
    const submit = (event: FormEvent) => {
        event.preventDefault();
        void save({ answer: 'STRESSFUL', parkedNote: note.trim() || null, unwind });
    };
    return (
        <Stack component="form" spacing={2} onSubmit={submit}>
            <TextField
                autoFocus
                autoComplete="off"
                label="What’s still on your mind?"
                helperText="It waits here until tomorrow morning."
                value={note}
                onChange={event => setNote(event.target.value)}
                inputProps={{ maxLength: 1000 }}
            />
            <Box>
                <Typography variant="subtitle2" sx={{ mb: 1 }}>What would help you unwind?</Typography>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                    {UNWIND_OPTIONS.map(option => (
                        <Chip
                            key={option}
                            label={option}
                            aria-pressed={unwind === option}
                            color={unwind === option ? 'primary' : 'default'}
                            onClick={() => setUnwind(unwind === option ? null : option)}
                        />
                    ))}
                </Box>
            </Box>
            <Button type="submit" variant="contained" disabled={saving} sx={{ alignSelf: 'flex-end' }}>Close the day</Button>
        </Stack>
    );
}

function MissedStep({ date, saving, save }: { date: string; saving: boolean; save: Save }) {
    const [thing, setThing] = useState('');
    const defaultTaskTime = useDefaultTaskTime();
    const [time, setTime] = useState(defaultTaskTime);
    const { errorFor, touch, touchAll } = useFieldErrors({
        thing: thing.trim() ? '' : 'Write the one thing first',
        time: time ? '' : 'Pick a time',
    });
    const { addTaskToState } = useGlobalTasks();
    // Kept so that retrying a failed save does not plan the thing twice.
    const planned = useRef<string | null>(null);

    const plan = async (choice: OneThingPlan) => {
        const name = thing.trim();
        const key = `${choice}:${name}:${time}`;
        if (planned.current === key) return;
        if (choice === 'NOW') {
            const targetEndAt = new Date(Date.now() + SMALL_WIN_MINUTES * 60_000).toISOString();
            await activityTimerStore.start({ title: name, targetEndAt });
        } else {
            const tomorrow = format(addDays(parseISO(date), 1), 'yyyy-MM-dd');
            const scheduledPerformDateTime = `${tomorrow}T${time}:00`;
            addTaskToState(await taskService.createTask({ name, description: '', tag: '', importance: 0, scheduledPerformDateTime }));
            plannedNotice.show(plannedForTomorrowText(name, scheduledPerformDateTime));
        }
        planned.current = key;
    };
    const choose = (choice: OneThingPlan) => {
        if (!touchAll()) return;
        void save({ answer: 'MISSED', oneThing: thing.trim(), oneThingPlan: choice }, () => plan(choice));
    };
    return (
        <Stack component="form" spacing={2} noValidate onSubmit={(event: FormEvent) => { event.preventDefault(); choose('TOMORROW'); }}>
            <TextField
                autoFocus
                autoComplete="off"
                label="What’s the one thing?"
                value={thing}
                onChange={event => setThing(event.target.value)}
                onBlur={() => touch('thing')}
                error={Boolean(errorFor('thing'))}
                helperText={errorFor('thing')}
                inputProps={{ maxLength: 200 }}
            />
            <AppTimeField label="Tomorrow at" value={time} onChange={setTime} clearable={false}
                          error={Boolean(errorFor('time'))} helperText={errorFor('time')} />
            <Box sx={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 1 }}>
                <Button onClick={() => choose('NOW')} disabled={saving}>{SMALL_WIN_MINUTES} minutes now</Button>
                <Button type="submit" variant="contained" disabled={saving}>Plan it for tomorrow</Button>
            </Box>
        </Stack>
    );
}

/** "How was today?" and the short follow-up that each answer needs. */
export function EveningCheckForm({ date, evening, onDone }: {
    date: string;
    evening: EveningEntry | null;
    onDone: () => void;
}) {
    const [step, setStep] = useState<EveningAnswer | null>(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const save = async (updates: Partial<EveningEntry>, before?: () => Promise<void>) => {
        setSaving(true);
        setError(null);
        try {
            await before?.();
            // A parked note outlives a changed answer; only the stressful step edits it.
            await eveningStore.save(date, { unwind: null, oneThing: null, oneThingPlan: null, ...updates });
            onDone();
        } catch (saveError) {
            console.error('Could not close the day:', saveError);
            setError('Could not save this right now. Try again.');
        } finally {
            setSaving(false);
        }
    };
    const choose = (answer: EveningAnswer) => {
        if (answer === 'GOOD' || answer === 'OUT') void save({ answer });
        else setStep(answer);
    };

    return (
        <Stack spacing={2} sx={{ pt: 0.5 }}>
            {error && <Alert severity="warning">{error}</Alert>}
            {evening?.oneThingPlan === 'TOMORROW' && (
                <Typography variant="body2" color="text.secondary">
                    “{evening.oneThing}” stays planned for tomorrow, whatever you pick.
                </Typography>
            )}
            {step === null && ANSWERS.map(({ answer, label }, index) => (
                <Button key={answer} variant="outlined" autoFocus={index === 0} disabled={saving}
                        onClick={() => choose(answer)} sx={{ py: 1.25, textTransform: 'none' }}>
                    {label}
                </Button>
            ))}
            {step === 'STRESSFUL' && <StressfulStep evening={evening} saving={saving} save={save} />}
            {step === 'MISSED' && <MissedStep date={date} saving={saving} save={save} />}
        </Stack>
    );
}
