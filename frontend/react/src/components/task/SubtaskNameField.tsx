import React from 'react';
import { Box, TextField } from '@mui/material';
import { clampedTaskNameSx, MAX_TASK_NAME_LINES, taskNameEditorSx } from './taskNameLines';
import { STRIKE_DURATION_MS, strikeThroughSx } from './taskCompletionMotion';

const nameTextSx = {
    fontFamily: 'inherit',
    fontSize: '1rem',
    fontWeight: 'inherit',
    letterSpacing: 'inherit',
    lineHeight: 1.45,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
    wordBreak: 'break-word',
    textAlign: 'left',
} as const;

/**
 * The name at rest, drawn over the field, whose own text is hidden meanwhile: a textarea can neither end its text in
 * dots nor draw the strikethrough. The field below still takes the click, so the cursor lands where it was clicked.
 */
function SubtaskNameText({ name, completed }: { name: string; completed: boolean }) {
    return (
        <Box
            aria-hidden="true"
            sx={theme => ({
                ...nameTextSx,
                ...clampedTaskNameSx,
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                pointerEvents: 'none',
                color: completed ? 'text.disabled' : 'text.primary',
                transition: `color ${STRIKE_DURATION_MS}ms`,
                '& > span': { display: 'block' },
                '& > span::before': {
                    content: 'attr(data-name)',
                    ...strikeThroughSx(completed, theme.palette.text.disabled),
                },
            })}
        >
            <span data-name={name} />
        </Box>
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
                maxRows={MAX_TASK_NAME_LINES}
                variant="standard"
                onChange={onChange}
                onBlur={event => {
                    event.currentTarget.scrollTop = 0;
                    onBlur(event);
                }}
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
                        color: readOnly ? 'transparent' : completed ? 'text.disabled' : 'text.primary',
                        textDecoration: completed && !readOnly ? 'line-through' : 'none',
                        ...nameTextSx,
                        ...taskNameEditorSx,
                        padding: 0,
                        cursor: 'text',
                    },
                }}
            />
            {readOnly && <SubtaskNameText name={value} completed={completed} />}
        </Box>
    );
});
