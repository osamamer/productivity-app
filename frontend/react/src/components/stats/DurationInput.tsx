import React, { useEffect, useRef, useState } from 'react';
import { Stack } from '@mui/material';
import { AppNumberField } from '../input/AppNumberField';
import { durationFromParts, durationParts, stepDurationMinutes, type DurationParts } from './durationInputUtils';

interface Props {
    value: number | null;
    onChange: (value: number | null) => void;
    autoFocus?: boolean;
    error?: boolean;
    ariaLabel?: string;
    onFocus?: React.FocusEventHandler<HTMLInputElement | HTMLTextAreaElement>;
    onBlur?: React.FocusEventHandler<HTMLInputElement | HTMLTextAreaElement>;
    onTabFromMinutes?: React.KeyboardEventHandler<HTMLDivElement>;
}

const MINUTES_STEP = 5;

/**
 * Hours and minutes side by side. Minutes may run past 59 while typing (90 is read as 1 h 30 m)
 * and are tidied into hours once focus leaves the pair.
 */
export function DurationInput({
    value,
    onChange,
    autoFocus = false,
    error = false,
    ariaLabel = 'Duration',
    onFocus,
    onBlur,
    onTabFromMinutes,
}: Props) {
    const [parts, setParts] = useState<DurationParts>(() => durationParts(value));
    const lastEmittedValue = useRef<number | null>(value);
    const hoursInputRef = useRef<HTMLInputElement | null>(null);
    const minutesInputRef = useRef<HTMLInputElement | null>(null);

    useEffect(() => {
        if (value === lastEmittedValue.current) return;
        lastEmittedValue.current = value;
        setParts(durationParts(value));
    }, [value]);

    const update = (next: DurationParts) => {
        setParts(next);
        const nextValue = durationFromParts(next);
        lastEmittedValue.current = nextValue;
        onChange(nextValue);
    };

    const typed = (field: keyof DurationParts) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        if (/^\d*$/.test(event.target.value)) update({ ...parts, [field]: event.target.value });
    };

    const handleBlur = (event: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const next = event.relatedTarget;
        if (next !== hoursInputRef.current && next !== minutesInputRef.current) {
            setParts(durationParts(durationFromParts(parts)));
        }
        onBlur?.(event);
    };

    const handleFocus = (event: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        event.target.select();
        onFocus?.(event);
    };

    return (
        <Stack direction="row" spacing={1} alignItems="center">
            <AppNumberField
                inputType="text"
                autoComplete="off"
                size="small"
                label="Hours"
                value={parts.hours}
                error={error}
                onChange={typed('hours')}
                onStepValueChange={hours => update({ ...parts, hours: String(hours) })}
                inputRef={hoursInputRef}
                onKeyDown={event => {
                    if (event.key !== 'Tab' || event.shiftKey || !minutesInputRef.current) return;
                    event.preventDefault();
                    minutesInputRef.current.focus();
                }}
                onFocus={handleFocus}
                onBlur={handleBlur}
                min={0}
                step={1}
                inputProps={{ inputMode: 'numeric', 'aria-label': `${ariaLabel} hours` }}
                autoFocus={autoFocus}
                sx={{ width: 88 }}
            />
            <AppNumberField
                inputType="text"
                autoComplete="off"
                size="small"
                label="Minutes"
                value={parts.minutes}
                error={error}
                onChange={typed('minutes')}
                onStepValueChange={minutes => update(stepDurationMinutes(parts, minutes))}
                inputRef={minutesInputRef}
                onKeyDown={event => {
                    if (event.key === 'Tab' && !event.shiftKey) onTabFromMinutes?.(event);
                }}
                onFocus={handleFocus}
                onBlur={handleBlur}
                step={MINUTES_STEP}
                inputProps={{ inputMode: 'numeric', 'aria-label': `${ariaLabel} minutes` }}
                sx={{ width: 96 }}
            />
        </Stack>
    );
}
