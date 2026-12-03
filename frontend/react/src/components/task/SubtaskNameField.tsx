import React from 'react';
import { Box, TextField } from '@mui/material';
import { STRIKE_DURATION_MS, strikeThroughSx } from './taskCompletionMotion';

const nameTextSx = {
    fontFamily: 'inherit',
    fontSize: '1rem',
    fontWeight: 'inherit',
    letterSpacing: 'inherit',
    lineHeight: 1.45,
    whiteSpace: 'pre-wrap',
    maxHeight: '4.35em',
    overflowWrap: 'anywhere',
    wordBreak: 'break-word',
    textAlign: 'left',
} as const;

/**
 * The strikethrough over the field: a textarea's own text has no inline box to draw it on, so an invisible copy of
 * the name that wraps the same way carries it. It does not follow the text of a name scrolled past three lines.
 */
function SubtaskStrike({ name, completed }: { name: string; completed: boolean }) {
    return (
        <Box
            aria-hidden="true"
            data-name={name}
            sx={theme => ({
                ...nameTextSx,
                position: 'absolute',
                inset: 0,
                overflow: 'hidden',
                pointerEvents: 'none',
                color: 'transparent',
                '&::before': {
                    content: 'attr(data-name)',
                    ...strikeThroughSx(completed, theme.palette.text.disabled),
                },
            })}
        />
    );
}

type SubtaskNameFieldProps = {
    value: string;
    completed: boolean;
    readOnly: boolean;
    inputRef?: React.Ref<HTMLInputElement | HTMLTextAreaElement>;
    onChange: React.ChangeEventHandler<HTMLInputElement | HTMLTextAreaElement>;
    onBlur: React.FocusEventHandler<HTMLInputElement | HTMLTextAreaElement>;
    onKeyDown: React.KeyboardEventHandler<HTMLDivElement>;
    ariaLabel: string;
};

export const SubtaskNameField = React.memo(function SubtaskNameField({
    value,
    completed,
    readOnly,
    inputRef,
    onChange,
    onBlur,
    onKeyDown,
    ariaLabel,
}: SubtaskNameFieldProps) {
    return (
        <Box sx={{ position: 'relative' }}>
            <TextField
                value={value}
                inputRef={inputRef}
                autoComplete="off"
                fullWidth
                multiline
                minRows={1}
                maxRows={3}
                variant="standard"
                onChange={onChange}
                onBlur={onBlur}
                onKeyDown={onKeyDown}
                InputProps={{ disableUnderline: true, readOnly }}
                inputProps={{
                    draggable: false,
                    'data-subtask-name-input': 'true',
                    'aria-label': ariaLabel,
                }}
                sx={{
                    '& .MuiInputBase-root': { alignItems: 'flex-start', padding: 0 },
                    '& .MuiInputBase-input': {
                        color: completed ? 'text.disabled' : 'text.primary',
                        textDecoration: completed && !readOnly ? 'line-through' : 'none',
                        transition: `color ${STRIKE_DURATION_MS}ms`,
                        ...nameTextSx,
                        overflowY: 'auto',
                        overflowX: 'hidden',
                        padding: 0,
                        cursor: 'text',
                    },
                }}
            />
            {readOnly && <SubtaskStrike name={value} completed={completed} />}
        </Box>
    );
});
