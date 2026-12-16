import { AlarmSettings } from '../alarms/AlarmSettings';
import { CompactPopover } from '../CompactPopover';
import {
    Alert, Box, Button, Checkbox, Chip, DialogActions, InputBase, ListItemIcon,
    DialogContent, DialogContentText, DialogTitle, FormControlLabel,
    Menu, MenuItem, Stack, Switch,
    TextField, Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import type { Theme } from '@mui/material/styles';
import { useRef, useState } from 'react';
import { CalendarEvent, CalendarEventInput, CalendarEventStatus } from '../../types/CalendarEvent';
import { Calendar, calendarColorHex } from '../../types/Calendar';
import { readEventTimePreferences, saveEventTimePreferences } from '../../services/utils/inputPreferences';
import { AppDateField, AppTimeField } from '../input/AppPickerFields';
import { useKeyboardDelete } from '../../hooks/useKeyboardDelete';
import { ScopeChoice } from '../task/when/ScopeChoice';
import type { ChangeScope } from '../task/when/whenModel';
import { reminderForDate } from '../../../../shared/eventReminder.ts';
import { TaskReminderPicker } from '../task/TaskReminderPicker';
import { RepeatEditor } from '../task/when/RepeatEditor';
import { fieldsFromRepeatRule, repeatRuleFromFields, type RepeatRule } from '../../../../shared/repeatRule.ts';
import { CalendarChipSelect, CalendarSelect } from './CalendarSelect';
import { ActivityPicker } from '../activity/ActivityPicker';
import { useActivities } from '../../hooks/useActivities';

type Props = {
    initialDate: string;
    /** HH:mm a new event starts and ends at, such as a span drawn out on the week planner. */
    initialStartTime?: string;
    initialEndTime?: string;
    initialTitle?: string;
    onTitleChange?: (title: string) => void;
    event?: CalendarEvent | null;
    calendars: Calendar[];
    visibleCalendars: Calendar[];
    occurrenceKey?: string;
    occurrenceDate?: string;
    occurrenceStatus?: CalendarEventStatus;
    autoFocusTitle?: boolean;
    hideTitleField?: boolean;
    hideRecurrenceFields?: boolean;
    autoSaveOnBlur?: boolean;
    onSave: (event: CalendarEventInput) => Promise<void>;
    onCancel: () => void;
    onDelete?: () => Promise<void>;
    onDeleteOccurrence?: () => Promise<void>;
    onDeleteFutureOccurrences?: () => Promise<void>;
    onCancelOccurrence?: () => Promise<void>;
    onRestoreOccurrence?: () => Promise<void>;
    onUpdateOccurrenceStatus?: (status: CalendarEventStatus) => Promise<void>;
};

type DeleteScope = 'occurrence' | 'future' | 'all';



const STATUS_OPTIONS: { value: CalendarEventStatus; label: string }[] = [
    { value: 'CONFIRMED', label: 'Confirmed' },
    { value: 'TENTATIVE', label: 'Tentative' },
    { value: 'CANCELLED', label: 'Cancelled' },
];

function eventStatusLabel(status: CalendarEventStatus): string {
    if (status === 'TENTATIVE') return 'Tentative';
    if (status === 'CANCELLED') return 'Cancelled';
    return 'Confirmed';
}

function eventStatusColor(status: CalendarEventStatus, theme: Theme, confirmedColor: string): string {
    if (status === 'CONFIRMED') return confirmedColor;
    if (status === 'TENTATIVE') return theme.palette.mode === 'dark' ? '#d9bc72' : '#ad7c2e';
    if (status === 'CANCELLED') return theme.palette.error.main;
    return confirmedColor;
}

function localDatePart(value: string | null | undefined, fallback: string): string {
    if (!value) return fallback;
    const date = new Date(value);
    const offset = date.getTimezoneOffset() * 60_000;
    return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}

function localTimePart(value: string | null | undefined, fallback: string): string {
    if (!value) return fallback;
    const date = new Date(value);
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function addHour(time: string): { time: string; crossesMidnight: boolean } {
    const [hours, minutes] = time.split(':').map(Number);
    const totalMinutes = hours * 60 + minutes + 60;
    const normalizedMinutes = totalMinutes % (24 * 60);
    return {
        time: `${String(Math.floor(normalizedMinutes / 60)).padStart(2, '0')}:${String(normalizedMinutes % 60).padStart(2, '0')}`,
        crossesMidnight: totalMinutes >= 24 * 60,
    };
}

function addDay(date: string): string {
    const nextDate = new Date(`${date}T12:00:00`);
    nextDate.setDate(nextDate.getDate() + 1);
    return `${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(2, '0')}-${String(nextDate.getDate()).padStart(2, '0')}`;
}

export function CalendarEventForm({
    initialDate,
    initialStartTime,
    initialEndTime,
    initialTitle = '',
    onTitleChange,
    event,
    calendars,
    visibleCalendars,
    occurrenceKey,
    occurrenceDate,
    occurrenceStatus,
    autoFocusTitle = true,
    hideTitleField = false,
    hideRecurrenceFields = false,
    autoSaveOnBlur = false,
    onSave,
    onCancel,
    onDelete,
    onDeleteOccurrence,
    onDeleteFutureOccurrences,
    onCancelOccurrence,
    onRestoreOccurrence,
    onUpdateOccurrenceStatus,
}: Props) {
    const theme = useTheme();
    const [rememberedTimes] = useState(() => event ? {} : readEventTimePreferences());
    const [title, setTitle] = useState(event?.title ?? initialTitle);
    const activities = useActivities() ?? [];
    const [activityId, setActivityId] = useState<string | null>(event?.activityId ?? null);
    const chooseActivity = (nextId: string | null) => {
        const previousName = activities.find(activity => activity.id === activityId)?.name;
        const nextName = activities.find(activity => activity.id === nextId)?.name;
        // An untitled chunk, or one still named after its old activity, takes the new name.
        if (nextName && (!title.trim() || title === previousName)) {
            setTitle(nextName);
            onTitleChange?.(nextName);
        }
        markAutoSaveDirty();
        setActivityId(nextId);
    };
    const [calendarId, setCalendarId] = useState(event?.calendarId
        ?? (visibleCalendars.length === 1 ? visibleCalendars[0].id : ''));
    const selectedCalendar = calendars.find(calendar => calendar.id === calendarId)
        ?? calendars.find(calendar => calendar.defaultCalendar);
    const selectedCalendarColor = calendarColorHex(selectedCalendar?.color, theme.palette.primary.main);
    const description = event?.description ?? '';
    const [allDay, setAllDay] = useState(event?.allDay ?? false);
    const [startDate, setStartDate] = useState(event?.startDate ?? localDatePart(event?.startTime, initialDate));
    const [endDate, setEndDate] = useState(event?.endDate ?? localDatePart(event?.endTime, initialDate));
    const [startTime, setStartTime] = useState(localTimePart(event?.startTime, initialStartTime ?? rememberedTimes.startTime ?? '17:00'));
    const [endTime, setEndTime] = useState(localTimePart(event?.endTime, initialEndTime ?? rememberedTimes.endTime ?? '18:00'));
    const [status, setStatus] = useState<CalendarEventStatus>(occurrenceStatus ?? event?.status ?? 'CONFIRMED');
    const [repeat, setRepeat] = useState<RepeatRule>(() => repeatRuleFromFields(event));
    const recurrenceFields = fieldsFromRepeatRule(repeat);
    const recurrenceFrequency = recurrenceFields.recurrenceFrequency;
    const savedReminder = event ? reminderForDate(event, occurrenceKey) : 1440;
    const [reminderMinutes, setReminderMinutes] = useState<number | null>(savedReminder);
    const [reminderScope, setReminderScope] = useState<ChangeScope>('occurrence');
    const [saving, setSaving] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [cancelMenuAnchor, setCancelMenuAnchor] = useState<HTMLElement | null>(null);
    const [statusMenuAnchor, setStatusMenuAnchor] = useState<HTMLElement | null>(null);
    const [deleteMenuAnchor, setDeleteMenuAnchor] = useState<HTMLElement | null>(null);
    const [deleteScope, setDeleteScope] = useState<DeleteScope | null>(null);
    const [deleteConfirmationOpen, setDeleteConfirmationOpen] = useState(false);
    const [deleteConfirmationAnchor, setDeleteConfirmationAnchor] = useState<{ top: number; left: number } | null>(null);
    const formRef = useRef<HTMLDivElement | null>(null);
    const autoSaveDirtyRef = useRef(false);
    const savingRef = useRef(false);
    const isRepeatingOccurrence = Boolean(
        event
        && (event.recurrenceFrequency ?? 'NONE') !== 'NONE'
        && occurrenceKey
    );

    const asksReminderScope = isRepeatingOccurrence && recurrenceFrequency !== 'NONE'
        && reminderMinutes !== savedReminder;

    const handleStartTimeChange = (nextStartTime: string) => {
        autoSaveDirtyRef.current = true;
        setStartTime(nextStartTime);
        if (!nextStartTime) return;

        const adjustedEnd = addHour(nextStartTime);
        setEndTime(adjustedEnd.time);
        if (startDate) setEndDate(adjustedEnd.crossesMidnight ? addDay(startDate) : startDate);
    };

    const handleStartDateChange = (nextStartDate: string) => {
        autoSaveDirtyRef.current = true;
        setStartDate(nextStartDate);
        if (!nextStartDate) return;

        if (allDay) {
            setEndDate(nextStartDate);
            return;
        }

        const adjustedEnd = addHour(startTime);
        setEndTime(adjustedEnd.time);
        setEndDate(adjustedEnd.crossesMidnight ? addDay(nextStartDate) : nextStartDate);
    };

    const buildInput = (): CalendarEventInput | null => {
        if (!title.trim()) {
            setError('Add a title for the event.');
            return null;
        }

        let startInstant: string | null = null;
        let endInstant: string | null = null;
        if (!allDay) {
            const start = new Date(`${startDate}T${startTime}:00`);
            const end = new Date(`${endDate}T${endTime}:00`);
            if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
                setError('Finish must be after the start.');
                return null;
            }
            startInstant = start.toISOString();
            endInstant = end.toISOString();
        } else if (endDate < startDate) {
            setError('Finish date cannot be before the start date.');
            return null;
        }

        return {
            title: (hideTitleField && event ? event.title : title).trim(),
            calendarId,
            activityId,
            description: description.trim(),
            allDay,
            startDate: allDay ? startDate : null,
            endDate: allDay ? endDate : null,
            startTime: startInstant,
            endTime: endInstant,
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
            status: isRepeatingOccurrence ? event!.status : status,
            ...recurrenceFields,
            recurrenceDaysOfWeek: recurrenceFields.recurrenceDaysOfWeek ?? [],
            // The event keeps the series reminder; a change for a repeating one is saved on its own below.
            ...(isRepeatingOccurrence && recurrenceFrequency !== 'NONE'
                ? { reminderMinutesBefore: event!.reminderMinutesBefore }
                : { reminderMinutesBefore: reminderMinutes }),
            ...(asksReminderScope && {
                reminderChange: {
                    scope: reminderScope === 'all' ? 'SERIES' as const : 'EVENT' as const,
                    occurrenceKey: occurrenceKey!,
                    minutesBefore: reminderMinutes,
                },
            }),
        };
    };

    const submit = async (statusOverride?: CalendarEventStatus) => {
        if (savingRef.current) return;
        const input = buildInput();
        if (!input) return;

        savingRef.current = true;
        setSaving(true);
        setError(null);
        try {
            if (isRepeatingOccurrence && statusOverride === undefined
                && onUpdateOccurrenceStatus && status !== occurrenceStatus) {
                await onUpdateOccurrenceStatus(status);
            }
            await onSave(statusOverride === undefined ? input : { ...input, status: statusOverride });
            if (!allDay) saveEventTimePreferences(startTime, endTime);
            autoSaveDirtyRef.current = false;
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Failed to save the event.');
        } finally {
            savingRef.current = false;
            setSaving(false);
        }
    };

    const saveWhenFocusLeavesForm = () => {
        if (!autoSaveOnBlur) return;
        window.setTimeout(() => {
            const activeElement = document.activeElement;
            if (formRef.current?.contains(activeElement)) return;
            if (activeElement instanceof HTMLElement
                && activeElement.closest('.MuiPickersPopper-root, .MuiPickersLayout-root, .MuiMenu-root, .MuiPopover-root, .MuiDialog-root')) {
                return;
            }
            if (autoSaveDirtyRef.current) void submit();
        }, 0);
    };

    const markAutoSaveDirty = () => {
        if (autoSaveOnBlur) autoSaveDirtyRef.current = true;
    };

    const occurrenceCanBeCancelled = Boolean(
        event
        && recurrenceFrequency !== 'NONE'
        && occurrenceKey
        && event.status !== 'CANCELLED'
        && onCancelOccurrence
        && occurrenceStatus !== 'CANCELLED'
    );
    const occurrenceCanBeRestored = Boolean(
        event
        && recurrenceFrequency !== 'NONE'
        && occurrenceKey
        && event.status !== 'CANCELLED'
        && onRestoreOccurrence
        && occurrenceStatus === 'CANCELLED'
    );
    const canCancelRepeatingEvent = Boolean(
        event
        && recurrenceFrequency !== 'NONE'
        && event.status !== 'CANCELLED'
        && (onCancelOccurrence || onSave)
    );

    const runOccurrenceAction = async (action: (() => Promise<void>) | undefined) => {
        if (!action) return;
        setDeleting(true);
        setError(null);
        try {
            await action();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Failed to update the event occurrence.');
            setDeleting(false);
        }
    };

    const openDeleteConfirmation = (scope: DeleteScope, anchor?: HTMLElement | null) => {
        setDeleteScope(scope);
        setDeleteConfirmationAnchor(anchor
            ? { top: anchor.getBoundingClientRect().bottom, left: anchor.getBoundingClientRect().left }
            : null);
        setDeleteConfirmationOpen(true);
    };

    const remove = async () => {
        if (!deleteScope
            || (deleteScope === 'occurrence' && !onDeleteOccurrence)
            || (deleteScope === 'future' && !onDeleteFutureOccurrences)
            || (deleteScope === 'all' && !onDelete)) return;
        setDeleteConfirmationOpen(false);
        setDeleting(true);
        setError(null);
        try {
            if (deleteScope === 'occurrence') await onDeleteOccurrence!();
            else if (deleteScope === 'future') await onDeleteFutureOccurrences!();
            else await onDelete!();
        } catch (e) {
            setError(e instanceof Error ? e.message : 'Failed to delete the event.');
            setDeleting(false);
        }
    };

    useKeyboardDelete({
        enabled: Boolean(onDelete) && !saving && !deleting && !deleteConfirmationOpen && !deleteMenuAnchor,
        allowDialog: true,
        onDelete: () => {
            if (event && recurrenceFrequency !== 'NONE' && occurrenceKey && onDeleteOccurrence) {
                openDeleteConfirmation('occurrence');
            } else {
                openDeleteConfirmation('all');
            }
        },
    });

    const canDeleteOccurrence = Boolean(
        event && recurrenceFrequency !== 'NONE' && occurrenceKey && onDeleteOccurrence,
    );

    return (
        <Box
            ref={formRef}
            onBlurCapture={saveWhenFocusLeavesForm}
            onChangeCapture={markAutoSaveDirty}
            sx={{ display: 'flex', flexDirection: 'column', gap: 2, p: 2 }}
        >
            {event && !hideTitleField ? (
                <DialogTitle component="div" sx={{ p: 0, pb: 0.5 }}>
                    <Stack direction="row" alignItems="center" spacing={1.5}>
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                            <InputBase
                                value={title}
                                onChange={changeEvent => { setTitle(changeEvent.target.value); onTitleChange?.(changeEvent.target.value); }}
                                onKeyDown={keyboardEvent => {
                                    if (keyboardEvent.key !== 'Enter' || keyboardEvent.shiftKey
                                        || keyboardEvent.nativeEvent.isComposing) return;
                                    keyboardEvent.preventDefault();
                                    void submit();
                                }}
                                inputProps={{ 'aria-label': 'Event title' }}
                                autoFocus={autoFocusTitle}
                                fullWidth
                                sx={{
                                    fontSize: '1.25rem',
                                    fontWeight: 500,
                                    lineHeight: 1.6,
                                    '& input': {
                                        p: 0,
                                        borderBottom: '1px solid transparent',
                                        '&:hover': { borderBottomColor: 'divider' },
                                        '&:focus': { borderBottomColor: 'primary.main' },
                                    },
                                }}
                            />
                        </Box>
                        <CalendarChipSelect
                            calendars={calendars}
                            value={calendarId}
                            onChange={value => { markAutoSaveDirty(); setCalendarId(value); }}
                        />
                    </Stack>
                </DialogTitle>
            ) : !hideTitleField ? (
                <TextField
                    label="Event title"
                    value={title}
                    onChange={e => { setTitle(e.target.value); onTitleChange?.(e.target.value); }}
                    onKeyDown={keyboardEvent => {
                        if (event || keyboardEvent.key !== 'Enter' || keyboardEvent.shiftKey
                            || keyboardEvent.nativeEvent.isComposing) return;
                        keyboardEvent.preventDefault();
                        void submit();
                    }}
                    autoFocus={autoFocusTitle}
                    autoComplete="off"
                    fullWidth
                />
            ) : null}
            {!event && visibleCalendars.length > 1 && (
                <CalendarSelect
                    calendars={visibleCalendars}
                    value={calendarId}
                    onChange={value => { markAutoSaveDirty(); setCalendarId(value); }}
                />
            )}

            {!event?.sourceId && <ActivityPicker activities={activities} value={activityId} onChange={chooseActivity} />}

            {event && recurrenceFrequency !== 'NONE' && occurrenceDate && (
                <Typography variant="caption" color="text.secondary">
                    Selected occurrence: {occurrenceDate}
                </Typography>
            )}

            <Stack direction="row" alignItems="center" justifyContent="space-between">
                <FormControlLabel
                    control={<Switch checked={allDay} onChange={e => { markAutoSaveDirty(); setAllDay(e.target.checked); }} />}
                    label="All day"
                />
                <Chip
                    size="medium"
                    label={eventStatusLabel(status)}
                    onClick={clickEvent => setStatusMenuAnchor(clickEvent.currentTarget)}
                    aria-label={`Change event status, currently ${eventStatusLabel(status)}`}
                    sx={theme => {
                        const color = eventStatusColor(status, theme, selectedCalendarColor);
                        return {
                            height: 30,
                            borderRadius: '8px',
                            color,
                            bgcolor: alpha(color, 0.1),
                            fontWeight: 600,
                            cursor: 'pointer',
                            '&:hover': { bgcolor: alpha(color, 0.13) },
                        };
                    }}
                />
            </Stack>

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                <AppDateField label="Start date" value={startDate} onChange={handleStartDateChange} />
                {!allDay && <AppTimeField label="Start time" value={startTime} onChange={handleStartTimeChange} />}
            </Stack>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                <AppDateField label="Finish date" value={endDate} onChange={value => { markAutoSaveDirty(); setEndDate(value); }} />
                {!allDay && <AppTimeField label="Finish time" value={endTime} onChange={value => { markAutoSaveDirty(); setEndTime(value); }} />}
            </Stack>

            {!hideRecurrenceFields && (
                <Box>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.75 }}>Repeat</Typography>
                    <RepeatEditor
                        value={repeat}
                        startDate={startDate}
                        onChange={next => { markAutoSaveDirty(); setRepeat(next); }}
                    />
                </Box>
            )}

            <TaskReminderPicker
                value={reminderMinutes}
                targetLabel="event"
                scheduledAt={startDate
                    ? `${startDate}T${allDay ? '00:00:00' : `${startTime}:00`}`
                    : null}
                disabled={!startDate || (!allDay && !startTime)}
                onChange={minutes => {
                    markAutoSaveDirty();
                    setReminderMinutes(minutes);
                    if (autoSaveOnBlur) window.setTimeout(() => void submit(), 0);
                }}
            />
            {event && reminderMinutes !== null && <AlarmSettings target={`events/${event.id}`} repeating={isRepeatingOccurrence} occurrenceKey={occurrenceKey} />}
            {asksReminderScope && (
                <ScopeChoice label="Apply the new reminder to" value={reminderScope} onChange={setReminderScope} />
            )}

            {error && <Alert severity="error">{error}</Alert>}
            <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent={onDelete ? 'space-between' : 'flex-end'} spacing={1}>
                <Stack direction="row" flexWrap="wrap" spacing={1} useFlexGap>
                    {occurrenceCanBeRestored && (
                        <Button color="primary" onClick={() => void runOccurrenceAction(onRestoreOccurrence)} disabled={saving || deleting}>
                            Restore this occurrence
                        </Button>
                    )}
                    {canCancelRepeatingEvent && (
                        <Button color="error" onClick={event => setCancelMenuAnchor(event.currentTarget)} disabled={saving || deleting}>
                            Cancel event
                        </Button>
                    )}
                    {onDelete && (
                        <Button
                            color="error"
                            onClick={buttonEvent => {
                                if (canDeleteOccurrence) setDeleteMenuAnchor(buttonEvent.currentTarget);
                                else openDeleteConfirmation('all', buttonEvent.currentTarget);
                            }}
                            disabled={saving || deleting}
                        >
                            Delete
                        </Button>
                    )}
                </Stack>
                <Stack
                    direction="row"
                    alignItems="center"
                    spacing={1}
                    sx={{ ml: { sm: 'auto' }, alignSelf: { xs: 'flex-end', sm: 'auto' } }}
                >
                    {!autoSaveOnBlur && (
                        <Button onClick={onCancel} disabled={saving || deleting}>Cancel</Button>
                    )}
                    {!autoSaveOnBlur && (
                        <Button variant="contained" onClick={() => void submit()} disabled={saving || deleting}>
                            {saving ? 'Saving…' : event ? 'Save' : 'Add event'}
                        </Button>
                    )}
                </Stack>
            </Stack>
            <Menu
                anchorEl={statusMenuAnchor}
                open={Boolean(statusMenuAnchor)}
                onClose={() => setStatusMenuAnchor(null)}
                MenuListProps={{ disablePadding: true }}
                slotProps={{ paper: { sx: { borderRadius: '8px' } } }}
            >
                {STATUS_OPTIONS.map(option => {
                    const color = eventStatusColor(option.value, theme, selectedCalendarColor);
                    return (
                        <MenuItem
                            key={option.value}
                            selected={option.value === status}
                            sx={menuTheme => ({
                                '&.Mui-selected': {
                                    backgroundColor: alpha(selectedCalendarColor, menuTheme.palette.mode === 'dark' ? 0.16 : 0.08),
                                },
                                '&.Mui-selected:hover': {
                                    backgroundColor: alpha(selectedCalendarColor, menuTheme.palette.mode === 'dark' ? 0.22 : 0.12),
                                },
                            })}
                            onClick={() => {
                                markAutoSaveDirty();
                                setStatus(option.value);
                                setStatusMenuAnchor(null);
                            }}
                        >
                            <ListItemIcon sx={{ minWidth: 28 }}>
                                <Checkbox
                                    size="small"
                                    checked={option.value === status}
                                    disableRipple
                                    onChange={() => {}}
                                    sx={{ p: 0, color, '&.Mui-checked': { color } }}
                                />
                            </ListItemIcon>
                            {option.label}
                        </MenuItem>
                    );
                })}
            </Menu>
            <Menu
                anchorEl={cancelMenuAnchor}
                open={Boolean(cancelMenuAnchor)}
                onClose={() => setCancelMenuAnchor(null)}
            >
                <MenuItem
                    disabled={!occurrenceCanBeCancelled}
                    onClick={() => {
                        setCancelMenuAnchor(null);
                        void runOccurrenceAction(onCancelOccurrence);
                    }}
                >
                    This occurrence
                </MenuItem>
                <MenuItem
                    onClick={() => {
                        setCancelMenuAnchor(null);
                        void submit('CANCELLED');
                    }}
                >
                All occurrences
                </MenuItem>
            </Menu>
            <Menu
                anchorEl={deleteMenuAnchor}
                open={Boolean(deleteMenuAnchor)}
                onClose={() => setDeleteMenuAnchor(null)}
            >
                <MenuItem
                    disabled={!canDeleteOccurrence}
                    onClick={() => {
                        setDeleteMenuAnchor(null);
                        openDeleteConfirmation('occurrence', deleteMenuAnchor);
                    }}
                >
                    This occurrence
                </MenuItem>
                <MenuItem
                    disabled={!canDeleteOccurrence || !onDeleteFutureOccurrences}
                    onClick={() => {
                        setDeleteMenuAnchor(null);
                        openDeleteConfirmation('future', deleteMenuAnchor);
                    }}
                >
                    Future occurrences
                </MenuItem>
                <MenuItem
                    onClick={() => {
                        setDeleteMenuAnchor(null);
                        openDeleteConfirmation('all', deleteMenuAnchor);
                    }}
                >
                    All occurrences
                </MenuItem>
            </Menu>
            <CompactPopover
                open={deleteConfirmationOpen}
                onClose={() => !deleting && setDeleteConfirmationOpen(false)}
                anchorPosition={deleteConfirmationAnchor ?? undefined}
                fullWidth={false}
                maxWidth={false}
                compactConfirmation
                slotProps={{
                    paper: {
                        sx: {
                            width: 'min(calc(100vw - 24px), 280px)',
                            maxWidth: 'min(calc(100vw - 24px), 280px)',
                            borderRadius: 1.5,
                        },
                    },
                }}
            >
                <DialogTitle sx={{ px: 1.5, pt: 1.25, pb: 0.5, fontSize: '0.9rem', lineHeight: 1.3 }}>
                    {deleteScope === 'occurrence'
                        ? 'Delete this occurrence?'
                        : deleteScope === 'future' ? 'Delete future occurrences?' : 'Delete event?'}
                </DialogTitle>
                <DialogContent sx={{ px: 1.5, py: 0.5 }}>
                    <DialogContentText sx={{ fontSize: '0.8rem', lineHeight: 1.4 }}>
                        {deleteScope === 'occurrence'
                            ? 'This occurrence will be removed from your calendar. This cannot be undone.'
                            : deleteScope === 'future'
                                ? 'All later occurrences will be removed from your calendar. This occurrence will remain.'
                            : event && recurrenceFrequency !== 'NONE'
                                ? 'All occurrences of this event will be removed from your calendar. This cannot be undone.'
                                : 'This event will be removed from your calendar. This cannot be undone.'}
                    </DialogContentText>
                </DialogContent>
                <DialogActions sx={{ px: 1.25, pt: 0.5, pb: 1, gap: 0.5 }}>
                    <Button size="small" onClick={() => setDeleteConfirmationOpen(false)} disabled={deleting}>Keep</Button>
                    <Button size="small" color="error" variant="contained" onClick={() => void remove()} disabled={deleting}>
                        {deleting ? 'Deleting…' : 'Delete'}
                    </Button>
                </DialogActions>
            </CompactPopover>
        </Box>
    );
}
