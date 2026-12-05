import { FormEvent, useState, useSyncExternalStore } from 'react';
import { Alert, Autocomplete, Box, Button, Chip, Stack, TextField, Typography } from '@mui/material';
import { addDays, format, parseISO } from 'date-fns';
import { useGlobalTasks } from '../../hooks/useGlobalTasks';
import { useFieldErrors } from '../../hooks/useFieldErrors';
import { taskService } from '../../services/api/taskService';
import { useDefaultTaskTime } from '../../hooks/useDefaultTaskTime';
import { plannedForTomorrowText, plannedNotice } from '../../services/plannedNotice';
import { useStartFocus } from '../../hooks/useStartFocus';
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

type Save = (updates: Partial<EveningEntry>, before?: () => Promise<void>) => Promise<void>;

function StressfulStep({ evening, save }: { evening: EveningEntry | null; save: Save }) {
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
            <Button type="submit" variant="contained" sx={{ alignSelf: 'flex-end' }}>Close the day</Button>
        </Stack>
    );
}

function MissedStep({ date, save }: { date: string; save: Save }) {
    const [thing, setThing] = useState('');
    const defaultTaskTime = useDefaultTaskTime();
    const [time, setTime] = useState(defaultTaskTime);
    const { errorFor, touch, touchAll } = useFieldErrors({
        thing: thing.trim() ? '' : 'Write the one thing first',
        time: time ? '' : 'Pick a time',
    });
    // Home's task set is enough to add one task; asking for every task would load them all.
    const { todayTasks, addTaskToState } = useGlobalTasks({ homeMode: true });
    const startFocus = useStartFocus();
    const openTasks = todayTasks.filter(task => !task.completed);

    const plan = async (choice: OneThingPlan) => {
        const name = thing.trim();
        if (choice === 'NOW') {
            const existing = openTasks.find(task => task.name === name);
            const task = existing
                ?? await taskService.createTask({ name, description: '', tag: '', importance: 0, scheduledPerformDateTime: '' });
            if (!existing) addTaskToState(task);
            await startFocus(task.taskId);
        } else {
            const tomorrow = format(addDays(parseISO(date), 1), 'yyyy-MM-dd');
            const scheduledPerformDateTime = `${tomorrow}T${time}:00`;
            addTaskToState(await taskService.createTask({ name, description: '', tag: '', importance: 0, scheduledPerformDateTime }));
            plannedNotice.show(plannedForTomorrowText(name, scheduledPerformDateTime));
        }
    };
    const choose = (choice: OneThingPlan) => {
        if (!touchAll()) return;
        void save({ answer: 'MISSED', oneThing: thing.trim(), oneThingPlan: choice }, () => plan(choice));
    };
    return (
        <Stack component="form" spacing={2} noValidate onSubmit={(event: FormEvent) => { event.preventDefault(); choose('TOMORROW'); }}>
            <Autocomplete
                freeSolo
                options={openTasks.map(task => task.name)}
                inputValue={thing}
                onInputChange={(_event, value) => setThing(value)}
                renderInput={params => (
                    <TextField
                        {...params}
                        autoFocus
                        autoComplete="off"
                        label="What’s the one thing?"
                        helperText={errorFor('thing') || 'Pick one of today’s tasks or write a new one.'}
                        error={Boolean(errorFor('thing'))}
                        onBlur={() => touch('thing')}
                        inputProps={{ ...params.inputProps, maxLength: 200 }}
                    />
                )}
            />
            <AppTimeField label="Tomorrow at" value={time} onChange={setTime} clearable={false}
                          error={Boolean(errorFor('time'))} helperText={errorFor('time')} />
            <Box sx={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 1 }}>
                <Button onClick={() => choose('NOW')}>Start focus now</Button>
                <Button type="submit" variant="contained">Plan it for tomorrow</Button>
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
    const failure = useSyncExternalStore(eveningStore.subscribe, () => eveningStore.snapshot().checkFailure);

    // Closes at once and saves behind it, so the next thing never waits on the network; a failure
    // brings the question back saying so.
    const save = async (updates: Partial<EveningEntry>, before?: () => Promise<void>) => {
        onDone();
        try {
            await before?.();
            // A parked note outlives a changed answer; only the stressful step edits it.
            await eveningStore.save(date, { unwind: null, oneThing: null, oneThingPlan: null, ...updates });
        } catch (saveError) {
            console.error('Could not close the day:', saveError);
            eveningStore.reportCheckFailure('Could not save this right now. Try again.');
        }
    };
    const choose = (answer: EveningAnswer) => {
        if (answer === 'GOOD' || answer === 'OUT') void save({ answer });
        else setStep(answer);
    };

    return (
        <Stack spacing={2} sx={{ pt: 0.5 }}>
            {failure && <Alert severity="warning">{failure}</Alert>}
            {evening?.oneThingPlan === 'TOMORROW' && (
                <Typography variant="body2" color="text.secondary">
                    “{evening.oneThing}” stays planned for tomorrow, whatever you pick.
                </Typography>
            )}
            {step === null && ANSWERS.map(({ answer, label }, index) => (
                <Button key={answer} variant="outlined" autoFocus={index === 0}
                        onClick={() => choose(answer)} sx={{ py: 1.25, textTransform: 'none' }}>
                    {label}
                </Button>
            ))}
            {step === 'STRESSFUL' && <StressfulStep evening={evening} save={save} />}
            {step === 'MISSED' && <MissedStep date={date} save={save} />}
        </Stack>
    );
}
