import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Box, Button, Checkbox, FormControlLabel, Popover, type PopoverActions, Skeleton, Stack, Tab, Tabs, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { addDays, format } from 'date-fns';
import { AppDateField, AppTimeField } from '../../input/AppPickerFields';
import { AlarmSettingFields } from '../../alarms/AlarmSettingFields';
import { isValidAlarmSetting } from '../../alarms/alarmSettingRules';
import { useAlarmSetting } from '../../alarms/useAlarmSetting';
import type { AlarmSetting } from '../../../services/api/alarms';
import { RepeatEditor } from './RepeatEditor';
import { ReminderChoice } from './ReminderChoice';
import { ScopeChoice } from './ScopeChoice';
import { useDefaultTaskTime } from '../../../hooks/useDefaultTaskTime';
import {
    describeChange,
    endDateOf,
    scheduleOf,
    type ChangeScope,
    type WhenChange,
    type WhenDraft,
} from './whenModel';

type Props = {
    open: boolean;
    anchorEl: HTMLElement | null;
    /** The schedule the popup starts from each time it opens. */
    value: WhenDraft;
    /** A task that already repeats: changes to its date, time or reminder ask "this occurrence or all". */
    repeating: boolean;
    /** Subtasks cannot repeat on their own. */
    canRepeat: boolean;
    /** Offer "Repeat subtasks" (only when the task has subtasks). */
    showRepeatSubtasks: boolean;
    /** Offer "Any day between" for one-off tasks; false where a task cannot take a date range. */
    allowRange?: boolean;
    /** Call `onApply` on Done even when nothing differs from `value` (a task still being typed). */
    applyUnchanged?: boolean;
    /** Whose alarm setting the popup also edits, such as `tasks/<id>`; left out where there is no saved task yet. */
    alarmTarget?: string;
    /** Extra props for the popup's paper, for example a data attribute marking it as part of an input. */
    paperProps?: Record<string, unknown>;
    onClose: () => void;
    /** Done was pressed (and the popup has closed itself through `onClose`). */
    onApply: (change: WhenChange, alarm?: AlarmSetting) => void;
};

function dayKey(offset: number): string {
    return format(addDays(new Date(), offset), 'yyyy-MM-dd');
}

/** The Date and time / Repeat popup; nothing is applied until Done. */
export function WhenPopup({
    open, anchorEl, value, repeating, canRepeat, showRepeatSubtasks,
    allowRange = true, applyUnchanged = false, alarmTarget, paperProps, onClose, onApply,
}: Props) {
    const [tab, setTab] = useState<'when' | 'repeat'>('when');
    const [draft, setDraft] = useState(value);
    const defaultTaskTime = useDefaultTaskTime();
    const [scheduleScope, setScheduleScope] = useState<ChangeScope>('occurrence');
    const [reminderScope, setReminderScope] = useState<ChangeScope>('occurrence');

    const alarm = useAlarmSetting(alarmTarget, open);
    const sizeObserver = useRef<ResizeObserver | null>(null);
    useEffect(() => () => sizeObserver.current?.disconnect(), []);
    const popover = useRef<PopoverActions | null>(null);
    // Content that grows while open, such as the alarm's sound options, must not push Done off the screen.
    const followSize = useCallback((content: HTMLElement | null) => {
        sizeObserver.current?.disconnect();
        if (!content || typeof ResizeObserver === 'undefined') return;
        sizeObserver.current = new ResizeObserver(() => popover.current?.updatePosition());
        sizeObserver.current.observe(content);
    }, []);

    useEffect(() => {
        if (!open) return;
        setDraft(value);
        setTab('when');
        setScheduleScope('occurrence');
        setReminderScope('occurrence');
        // Only a fresh opening starts over; edits to `value` while it is open are not meant to reset it.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const update = (changes: Partial<WhenDraft>) => setDraft(previous => {
        const next = { ...previous, ...changes };
        return next.date ? next : { ...next, reminderMinutesBefore: null };
    });
    const change = describeChange(value, draft, { scheduleScope, reminderScope });
    const hasReminder = draft.reminderMinutesBefore !== null;
    const alarmChanged = hasReminder && alarm.changed;
    const save = () => {
        onClose();
        if (applyUnchanged || change.scheduleChanged || change.reminderChanged || change.repeatChanged || alarmChanged) {
            onApply(change, alarmChanged ? alarm.draft : undefined);
        }
    };
    // A repeat chosen in this popup applies to the whole series already; only an existing one asks.
    const askScope = repeating && value.repeat.kind !== 'NONE';
    // A range is for one-off tasks; the reminder fires at the time on its first day.
    const canHaveRange = allowRange && !repeating && draft.repeat.kind === 'NONE';
    const ranged = canHaveRange && Boolean(draft.date) && draft.endDate !== '';
    const quickDates: { label: string; date: string }[] = [
        { label: 'Today', date: dayKey(0) },
        { label: 'Tomorrow', date: dayKey(1) },
        { label: 'Next week', date: dayKey(7) },
    ];

    return (
        <Popover
            open={open}
            action={popover}
            anchorEl={anchorEl}
            onClose={onClose}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
            transformOrigin={{ vertical: 'top', horizontal: 'left' }}
            onClick={event => event.stopPropagation()}
            slotProps={{ paper: { ...paperProps, sx: { width: 380, maxWidth: 'calc(100vw - 32px)', p: 2, borderRadius: 3, mt: 0.75 } } }}
        >
            <div ref={followSize}>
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
                        {alarmTarget && hasReminder && (
                            <WhenSection label="Remind me with">
                                {alarm.prefs && alarm.draft
                                    ? <AlarmSettingFields value={alarm.draft} prefs={alarm.prefs} onChange={alarm.setDraft} />
                                    : alarm.failed
                                        ? <Typography variant="body2" color="text.secondary">Couldn’t load the alarm choice. Close this and try again.</Typography>
                                        : <Skeleton variant="rounded" height={34} />}
                            </WhenSection>
                        )}
                        {askScope && (change.reminderChanged || alarmChanged) && (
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
                    <Button onClick={onClose} sx={{ textTransform: 'none' }}>Cancel</Button>
                    <Button
                        variant="contained"
                        disableElevation
                        disabled={(draft.repeat.kind !== 'NONE' && !scheduleOf(draft)) || (ranged && !endDateOf(draft))
                            || (alarmChanged && Boolean(alarm.draft) && !isValidAlarmSetting(alarm.draft!))}
                        onClick={save}
                        sx={{ textTransform: 'none' }}
                    >
                        Done
                    </Button>
                </Box>
            </div>
        </Popover>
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
