import { useRef, useState } from 'react';
import { Box } from '@mui/material';
import CalendarTodayRoundedIcon from '@mui/icons-material/CalendarTodayRounded';
import RepeatRoundedIcon from '@mui/icons-material/RepeatRounded';
import NotificationsNoneRoundedIcon from '@mui/icons-material/NotificationsNoneRounded';
import NotificationsActiveOutlinedIcon from '@mui/icons-material/NotificationsActiveOutlined';
import { alpha } from '@mui/material/styles';
import { repeatSummary } from '../../../../../shared/repeatRule.ts';
import { WhenPopup } from './WhenPopup';
import { useWhenRowFit } from './useWhenRowFit';
import { alarms, type AlarmSetting } from '../../../services/api/alarms';
import { backgroundWork } from '../../../services/backgroundWork';
import {
    reminderLabel,
    scheduleLabel,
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
    /** The task whose reminder can be made an alarm in the popup. */
    alarmTaskId?: string;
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

/**
 * One row that always stays the same height, showing the date and time, how it repeats and the reminder.
 * Clicking it opens a popup with a Date and time tab and a Repeat tab; nothing is saved until Done.
 */
export function TaskWhenField({ value, repeating, canRepeat, showRepeatSubtasks, disabled = false, alarmTaskId, onSave }: Props) {
    const anchorRef = useRef<HTMLButtonElement | null>(null);
    const [open, setOpen] = useState(false);
    const schedule = scheduleLabel(value);
    const repeat = repeatSummary(value.repeat);
    const reminder = reminderLabel(value.reminderMinutesBefore, canRepeat && value.repeat.kind !== 'NONE');
    useWhenRowFit(anchorRef, `${schedule}|${canRepeat ? repeat : ''}|${reminder}`);

    const alarmTarget = alarmTaskId ? `tasks/${alarmTaskId}` : undefined;

    const save = (change: WhenChange, alarm?: AlarmSetting) => {
        const wholeSeries = repeating ? change.reminderScope === 'all' : change.next.repeat.kind !== 'NONE';
        // Repeating tasks can take a while to save, so the popup closes at once.
        backgroundWork.run('Saving the schedule…', "Couldn't save the schedule", async () => {
            if (change.scheduleChanged || change.reminderChanged || change.repeatChanged) await onSave(change);
            if (alarm && alarmTarget) await alarms(alarmTarget, { ...alarm, scope: wholeSeries ? 'SERIES' : 'OCCURRENCE' });
        });
    };

    return (
        <>
            <Box
                component="button"
                type="button"
                ref={anchorRef}
                disabled={disabled}
                onClick={() => setOpen(true)}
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

            <WhenPopup
                open={open}
                anchorEl={anchorRef.current}
                value={value}
                repeating={repeating}
                canRepeat={canRepeat}
                showRepeatSubtasks={showRepeatSubtasks}
                alarmTarget={alarmTarget}
                onClose={() => setOpen(false)}
                onApply={save}
            />
        </>
    );
}
