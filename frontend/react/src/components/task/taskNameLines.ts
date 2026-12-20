/** Longer task names end in dots; the editor shows this many lines and follows the cursor through the rest. */
export const MAX_TASK_NAME_LINES = 4;

export const clampedTaskNameSx = {
    display: '-webkit-box',
    WebkitBoxOrient: 'vertical',
    WebkitLineClamp: MAX_TASK_NAME_LINES,
    overflow: 'hidden',
} as const;

/** For a field with `maxRows` of MAX_TASK_NAME_LINES: it still scrolls with the cursor, without a scrollbar. */
export const taskNameEditorSx = {
    overflowX: 'hidden',
    scrollbarWidth: 'none',
    '&::-webkit-scrollbar': { display: 'none' },
} as const;
