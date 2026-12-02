import type { FocusEventHandler, KeyboardEventHandler, ReactNode } from 'react';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { TimePicker } from '@mui/x-date-pickers/TimePicker';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import type { SxProps, Theme } from '@mui/material/styles';

type PickerFieldProps = {
    label?: string;
    helperText?: ReactNode;
    error?: boolean;
    disabled?: boolean;
    readOnly?: boolean;
    autoFocus?: boolean;
    fullWidth?: boolean;
    size?: 'small' | 'medium';
    sx?: SxProps<Theme>;
    inputProps?: Record<string, unknown>;
    onFocus?: FocusEventHandler<HTMLInputElement | HTMLTextAreaElement>;
    onBlur?: FocusEventHandler<HTMLInputElement | HTMLTextAreaElement>;
    onKeyDown?: KeyboardEventHandler<HTMLDivElement>;
    /** Shows a clear button; leave it off in narrow places, where it squeezes the value out of view. */
    clearable?: boolean;
};

export type AppDateFieldProps = PickerFieldProps & {
    value: string;
    onChange: (value: string) => void;
    minDate?: string;
    format?: string;
};

export type AppTimeFieldProps = PickerFieldProps & {
    value: string;
    onChange: (value: string) => void;
    minutesStep?: number;
    onOpen?: () => void;
    onClose?: () => void;
};

function parseDateOnly(value: string): Date | null {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year
        && date.getMonth() === month - 1
        && date.getDate() === day
        ? date
        : null;
}

function formatDateOnly(value: Date | null): string {
    if (!value || Number.isNaN(value.getTime())) return '';
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}

function parseTime(value: string): Date | null {
    if (!/^\d{2}:\d{2}$/.test(value)) return null;
    const [hours, minutes] = value.split(':').map(Number);
    if (hours > 23 || minutes > 59) return null;
    const date = new Date();
    date.setHours(hours, minutes, 0, 0);
    return date;
}

function formatTime(value: Date | null): string {
    if (!value || Number.isNaN(value.getTime())) return '';
    return `${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`;
}

function pickerPopperSx(theme: Theme) {
    return {
        '& .MuiPaper-root': {
            borderRadius: 3,
            backgroundImage: 'none',
            backgroundColor: theme.palette.background.paper,
            border: `1px solid ${theme.palette.divider}`,
            boxShadow: theme.shadows[8],
            overflow: 'hidden',
        },
    };
}

// The Cancel/OK bar is wider than the two clock columns, and MUI's grid gives the spare width to an empty
// toolbar column on the left; stack the clock above the bar so its columns share the whole width.
function timePopperSx(theme: Theme) {
    return {
        ...pickerPopperSx(theme),
        '& .MuiPickersLayout-root': { display: 'flex', flexDirection: 'column' },
        '& .MuiMultiSectionDigitalClockSection-root': { flex: 1 },
        '& .MuiMultiSectionDigitalClockSection-item': { width: 'auto' },
    };
}

function pickerTextFieldProps({
    helperText,
    error,
    disabled,
    readOnly,
    autoFocus,
    fullWidth = true,
    size = 'small',
    sx,
    inputProps,
    onFocus,
    onBlur,
}: Omit<PickerFieldProps, 'label' | 'clearable'>) {
    return {
        fullWidth,
        size,
        helperText,
        error,
        disabled,
        autoFocus,
        sx,
        onFocus,
        onBlur,
        inputProps: {
            ...inputProps,
            readOnly,
        },
    };
}

export function AppDateField({ label, value, onChange, minDate, format = 'MMM d, yyyy', clearable = true, ...props }: AppDateFieldProps) {
    return (
        <LocalizationProvider dateAdapter={AdapterDateFns}>
            <DatePicker
                label={label}
                value={parseDateOnly(value)}
                onChange={date => onChange(formatDateOnly(date))}
                minDate={minDate ? parseDateOnly(minDate) ?? undefined : undefined}
                format={format}
                slotProps={{
                    field: { clearable },
                    textField: pickerTextFieldProps(props),
                    popper: { sx: pickerPopperSx },
                }}
            />
        </LocalizationProvider>
    );
}

export function AppTimeField({ label, value, onChange, minutesStep = 1, onOpen, onClose, clearable = true, ...props }: AppTimeFieldProps) {
    const handleKeyDown: KeyboardEventHandler<HTMLDivElement> = event => {
        props.onKeyDown?.(event);
        if (event.defaultPrevented || event.key !== 'Tab') return;

        const activeSection = event.target as HTMLElement;
        const activeLabel = activeSection.getAttribute('aria-label')?.toLowerCase() ?? '';
        const targetLabel = event.shiftKey ? 'hour' : 'minute';
        const expectedActiveLabel = event.shiftKey ? 'minute' : 'hour';
        if (!activeLabel.includes(expectedActiveLabel)) return;

        const targetSection = Array.from(
            event.currentTarget.querySelectorAll<HTMLElement>('[role="spinbutton"]'),
        ).find(section => section.getAttribute('aria-label')?.toLowerCase().includes(targetLabel));
        if (!targetSection) return;

        event.preventDefault();
        targetSection.focus();
    };

    return (
        <LocalizationProvider dateAdapter={AdapterDateFns}>
            <TimePicker
                label={label}
                value={parseTime(value)}
                onChange={time => onChange(formatTime(time))}
                ampm={false}
                format="HH:mm"
                minutesStep={minutesStep}
                onOpen={onOpen}
                onClose={onClose}
                slotProps={{
                    field: { clearable, onKeyDown: handleKeyDown },
                    textField: pickerTextFieldProps(props),
                    popper: { sx: timePopperSx },
                }}
            />
        </LocalizationProvider>
    );
}
