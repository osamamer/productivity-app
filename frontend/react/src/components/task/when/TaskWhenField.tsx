import { useRef, useState, type ReactNode } from 'react';
import { Box, Button, Checkbox, FormControlLabel, Popover, Stack, Tab, Tabs, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import CalendarTodayRoundedIcon from '@mui/icons-material/CalendarTodayRounded';
import RepeatRoundedIcon from '@mui/icons-material/RepeatRounded';
import NotificationsNoneRoundedIcon from '@mui/icons-material/NotificationsNoneRounded';
import NotificationsActiveOutlinedIcon from '@mui/icons-material/NotificationsActiveOutlined';
import { alpha } from '@mui/material/styles';
import { addDays, format } from 'date-fns';
import { AppDateField, AppTimeField } from '../../input/AppPickerFields';
import { repeatSummary } from '../../../../../shared/repeatRule.ts';
import { RepeatEditor } from './RepeatEditor';
import { ReminderChoice } from './ReminderChoice';
import { ScopeChoice } from './ScopeChoice';
import { useWhenRowFit } from './useWhenRowFit';
import { useDefaultTaskTime } from '../../../hooks/useDefaultTaskTime';
import { backgroundWork } from '../../../services/backgroundWork';
import {
    describeChange,
    endDateOf,
    reminderLabel,
    scheduleLabel,
    scheduleOf,
    type ChangeScope,
    type WhenChange,
    type WhenDraft,
} from './whenModel';

type Props = {
    value: WhenDraft;
    /** A task that already repeats: changes to its date, time or reminder ask "this occurrence or all". */
    repeating: boolean;
    /** Subtasks cannot repeat on their own. */
    canRepeat: boolean;
    /** Offer "Repeat subtasks" (only when the task has subtasks). */
    showRepeatSubtasks: boolean;
    disabled?: boolean;
    onSave: (change: WhenChange) => void | Promise<void>;
};

// Sized in em so that the whole row shrinks with its font (see useWhenRowFit).
const SEGMENT_SX = {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    gap: '0.5em',
    px: '1em',
    flexShrink: 0,
    whiteSpace: 'nowrap',
    '& svg': { fontSize: '1.18em', color: 'text.secondary', flexShrink: 0 },
} as const;

// A short centred line between segments, rather than a full-height border.
const SEPARATED_SX = {
    '&::before': {
        content: '""',
        position: 'absolute',
        left: 0,
        top: '50%',
        height: 18,
        transform: 'translateY(-50%)',
        borderLeft: 1,
        borderColor: 'divider',
    },
} as const;

function dayKey(offset: number): string {
    return format(addDays(new Date(), offset), 'yyyy-MM-dd');
}

/**
 * One row that always stays the same height, showing the date and time, how it repeats and the reminder.
 * Clicking it opens a popup with a Date and time tab and a Repeat tab; nothing is saved until Done.
 */
export function TaskWhenField({ value, repeating, canRepeat, showRepeatSubtasks, disabled = false, onSave }: Props) {
    const anchorRef = useRef<HTMLButtonElement | null>(null);
    const [open, setOpen] = useState(false);
    const [tab, setTab] = useState<'when' | 'repeat'>('when');
    const [draft, setDraft] = useState(value);
    const defaultTaskTime = useDefaultTaskTime();
    const [scheduleScope, setScheduleScope] = useState<ChangeScope>('occurrence');
    const [reminderScope, setReminderScope] = useState<ChangeScope>('occurrence');

    const schedule = scheduleLabel(value);
    const repeat = repeatSummary(value.repeat);
    const reminder = reminderLabel(value.reminderMinutesBefore, canRepeat && value.repeat.kind !== 'NONE');
    useWhenRowFit(anchorRef, `${schedule}|${canRepeat ? repeat : ''}|${reminder}`);

    const openPopup = (nextTab: 'when' | 'repeat') => {
        setDraft(value);
        setTab(nextTab);
        setScheduleScope('occurrence');
        setReminderScope('occurrence');
        setOpen(true);
    };
    const update = (changes: Partial<WhenDraft>) => setDraft(previous => {
        const next = { ...previous, ...changes };
        return next.date ? next : { ...next, reminderMinutesBefore: null };
    });
    const change = describeChange(value, draft, { scheduleScope, reminderScope });
    const save = () => {
        if (!change.scheduleChanged && !change.reminderChanged && !change.repeatChanged) {
            setOpen(false);
            return;
        }
        // Repeating tasks can take a while to save, so the popup closes at once.
        setOpen(false);
        backgroundWork.run('Saving the schedule…', "Couldn't save the schedule", async () => onSave(change));
    };
    // A repeat chosen in this popup applies to the whole series already; only an existing one asks.
    const askScope = repeating && value.repeat.kind !== 'NONE';
    // A range is for one-off tasks; the reminder fires at the time on its first day.
    const canHaveRange = !repeating && draft.repeat.kind === 'NONE';
    const ranged = canHaveRange && Boolean(draft.date) && draft.endDate !== '';
    const quickDates: { label: string; date: string }[] = [
        { label: 'Today', date: dayKey(0) },
        { label: 'Tomorrow', date: dayKey(1) },
        { label: 'Next week', date: dayKey(7) },
    ];

    return (
        <>
            <Box
                component="button"
                type="button"
                ref={anchorRef}
                disabled={disabled}
                onClick={() => openPopup('when')}
                aria-label={`When: ${schedule}, ${repeat}, ${reminderLabel(value.reminderMinutesBefore)}`}
                sx={theme => ({
                    // The row fits itself to its parent, so its content must never widen the parent.
                    containerType: 'inline-size',
                    display: 'flex',
                    alignItems: 'center',
                    width: '100%',
                    height: 40,
                    p: 0,
                    // Same outline as the other outlined fields in task details, with no fill of its own.
                    border: `1px solid ${alpha(theme.palette.text.primary, 0.23)}`,
                    borderRadius: `${theme.shape.borderRadius}px`,
                    bgcolor: 'transparent',
                    color: 'text.primary',
                    font: 'inherit',
                    fontSize: '0.95rem',
                    textAlign: 'left',
                    cursor: disabled ? 'default' : 'pointer',
                    opacity: disabled ? 0.6 : 1,
                    overflow: 'hidden',
                    '&:hover': disabled ? undefined : { borderColor: theme.palette.text.primary },
                    '&:focus-visible': { outline: 'none', borderColor: theme.palette.primary.main, boxShadow: `inset 0 0 0 1px ${theme.palette.primary.main}` },
                    '& .when-short': { display: 'none' },
                    '&[data-detail="short"], &[data-detail="compact"]': {
                        '& .when-full': { display: 'none' },
                        '& .when-short': { display: 'inline' },
                    },
                    '&[data-detail="compact"]': {
                        '& .when-segment': { px: '0.6em' },
                        '& .when-no-reminder': { display: 'none' },
                    },
                })}
            >
                <Box className="when-segment" sx={SEGMENT_SX}>
                    <CalendarTodayRoundedIcon />
                    <Box component="span" sx={{ color: value.date ? 'text.primary' : 'text.disabled' }}>
                        {schedule}
                    </Box>
                </Box>
                {canRepeat && (
                    <Box className="when-segment" sx={{ ...SEGMENT_SX, ...SEPARATED_SX, flexGrow: 1 }}>
                        <RepeatRoundedIcon />
                        <Box component="span" sx={{ color: value.repeat.kind === 'NONE' ? 'text.disabled' : 'text.primary' }}>
                            <span className="when-full">{repeat}</span>
                            <span className="when-short">{repeatSummary(value.repeat, true)}</span>
                        </Box>
                    </Box>
                )}
                <Box
                    className="when-segment"
                    sx={{
                        ...SEGMENT_SX,
                        ...SEPARATED_SX,
                        ...(canRepeat ? {} : { flexGrow: 1 }),
                        ...(value.reminderMinutesBefore !== null ? { '& svg': { ...SEGMENT_SX['& svg'], color: 'primary.main' } } : {}),
                    }}
                >
                    {value.reminderMinutesBefore === null
                        ? <NotificationsNoneRoundedIcon />
                        : <NotificationsActiveOutlinedIcon />}
                    <Box
                        component="span"
                        className={value.reminderMinutesBefore === null ? 'when-no-reminder' : undefined}
                        sx={{ color: value.reminderMinutesBefore === null ? 'text.disabled' : 'text.primary' }}
                    >
                        {reminder}
                    </Box>
                </Box>
            </Box>

            <Popover
                open={open}
                anchorEl={anchorRef.current}
                onClose={() => setOpen(false)}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
                transformOrigin={{ vertical: 'top', horizontal: 'left' }}
                onClick={event => event.stopPropagation()}
                slotProps={{ paper: { sx: { width: 380, maxWidth: 'calc(100vw - 32px)', p: 2, borderRadius: 3, mt: 0.75 } } }}
            >
                <Tabs
                    value={tab}
                    onChange={(_event, next: 'when' | 'repeat') => setTab(next)}
                    sx={{ minHeight: 36, mb: 2, borderBottom: 1, borderColor: 'divider', '& .MuiTab-root': { minHeight: 36, textTransform: 'none', px: 1.5 } }}
                >
                    <Tab value="when" label="Date and time" />
                    {canRepeat && <Tab value="repeat" label="Repeat" />}
                </Tabs>

                {tab === 'when' ? (
                    <Stack spacing={1.5}>
                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
                            {quickDates.map(quick => (
                                <Button
                                    key={quick.label}
                                    size="small"
                                    variant={draft.date === quick.date ? 'contained' : 'outlined'}
                                    disableElevation
                                    onClick={() => update({ date: quick.date, endDate: '' })}
                                    sx={{ textTransform: 'none', borderRadius: 999, py: 0.25 }}
                                >
                                    {quick.label}
                                </Button>
                            ))}
                            <Button
                                size="small"
                                variant={draft.date ? 'outlined' : 'contained'}
                                disableElevation
                                disabled={draft.repeat.kind !== 'NONE'}
                                onClick={() => update({ date: '', endDate: '' })}
                                sx={{ textTransform: 'none', borderRadius: 999, py: 0.25 }}
                            >
                                No date
                            </Button>
                        </Box>
                        {canHaveRange && draft.date && (
                            <ToggleButtonGroup
                                exclusive
                                size="small"
                                fullWidth
                                value={ranged ? 'range' : 'day'}
                                onChange={(_event, mode: 'day' | 'range' | null) => {
                                    if (mode) update({ endDate: mode === 'range' ? format(addDays(new Date(`${draft.date}T12:00:00`), 2), 'yyyy-MM-dd') : '' });
                                }}
                                sx={{ '& .MuiToggleButton-root': { textTransform: 'none', py: 0.5 } }}
                            >
                                <ToggleButton value="day">On a day</ToggleButton>
                                <ToggleButton value="range">Any day between</ToggleButton>
                            </ToggleButtonGroup>
                        )}
                        {ranged && (
                            <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 1 }}>
                                <AppDateField label="From" value={draft.date} clearable={false} onChange={date => update({ date })} />
                                <AppDateField
                                    label="Until"
                                    value={draft.endDate}
                                    clearable={false}
                                    error={!endDateOf(draft)}
                                    helperText={endDateOf(draft) ? undefined : 'Pick a day after the first'}
                                    onChange={endDate => update({ endDate })}
                                />
                            </Box>
                        )}
                        <Box sx={{ display: 'grid', gridTemplateColumns: ranged ? 'minmax(0, 1fr)' : 'minmax(0, 3fr) minmax(0, 2fr)', gap: 1 }}>
                            {/* No clear buttons: "No date" clears the date and a time is always set. */}
                            {!ranged && <AppDateField label="Date" value={draft.date} clearable={false} onChange={date => update({ date })} />}
                            <AppTimeField
                                label="Time"
                                clearable={false}
                                value={draft.time}
                                disabled={!draft.date}
                                onChange={time => update({ time: time || defaultTaskTime })}
                            />
                        </Box>
                        {askScope && change.scheduleChanged && draft.date && (
                            <ScopeChoice label="Apply the new date and time to" value={scheduleScope} onChange={setScheduleScope} />
                        )}
                        <WhenSection label="Reminder">
                            <ReminderChoice
                                value={draft.reminderMinutesBefore}
                                disabled={!draft.date}
                                onChange={reminderMinutesBefore => update({ reminderMinutesBefore })}
                            />
                        </WhenSection>
                        {askScope && change.reminderChanged && (
                            <ScopeChoice label="Apply the new reminder to" value={reminderScope} onChange={setReminderScope} />
                        )}
                    </Stack>
                ) : (
                    <RepeatEditor
                        value={draft.repeat}
                        startDate={draft.date}
                        onChange={repeat => update({ repeat })}
                    >
                        {showRepeatSubtasks && (
                            <FormControlLabel
                                control={(
                                    <Checkbox
                                        size="small"
                                        checked={draft.repeatSubtasks}
                                        onChange={event => update({ repeatSubtasks: event.target.checked })}
                                    />
                                )}
                                label={<Typography variant="body2">Repeat subtasks with each occurrence</Typography>}
                            />
                        )}
                    </RepeatEditor>
                )}

                {tab === 'repeat' && askScope && change.repeatChanged && (
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
                        Repeat changes apply to every upcoming occurrence.
                    </Typography>
                )}
                <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1, mt: 2 }}>
                    <Button onClick={() => setOpen(false)} sx={{ textTransform: 'none' }}>Cancel</Button>
                    <Button
                        variant="contained"
                        disableElevation
                        disabled={(draft.repeat.kind !== 'NONE' && !scheduleOf(draft)) || (ranged && !endDateOf(draft))}
                        onClick={() => void save()}
                        sx={{ textTransform: 'none' }}
                    >
                        Done
                    </Button>
                </Box>
            </Popover>
        </>
    );
}

function WhenSection({ label, children }: { label: string; children: ReactNode }) {
    return (
        <Box>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>{label}</Typography>
            {children}
        </Box>
    );
}
