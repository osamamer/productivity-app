import type { Theme } from '@mui/material';

export function pickerPopperSx(theme: Theme) {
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

// The clock has one fixed size, whatever it contains: MUI sizes the popper to its content, so the two
// scrolling columns and the Cancel/OK bar used to pull the width around as they appeared and the options changed.
const TIME_CLOCK_WIDTH = 224;
const TIME_CLOCK_HEIGHT = 232;

export function timePopperSx(theme: Theme) {
    return {
        ...pickerPopperSx(theme),
        '& .MuiPickersLayout-root': {
            display: 'flex',
            flexDirection: 'column',
            width: TIME_CLOCK_WIDTH,
            minWidth: TIME_CLOCK_WIDTH,
            maxWidth: TIME_CLOCK_WIDTH,
        },
        '& .MuiPickersLayout-contentWrapper': { width: '100%' },
        '& .MuiMultiSectionDigitalClock-root': {
            width: '100%',
            height: TIME_CLOCK_HEIGHT,
            maxHeight: TIME_CLOCK_HEIGHT,
            borderBottom: 'none',
        },
        '& .MuiMultiSectionDigitalClockSection-root': {
            flex: 1,
            width: 'auto',
            maxHeight: TIME_CLOCK_HEIGHT,
            scrollbarWidth: 'none',
            '&::-webkit-scrollbar': { display: 'none' },
            '&:after': { display: 'none' },
        },
        '& .MuiMultiSectionDigitalClockSection-item': { width: 'auto', margin: '1px 6px', borderRadius: 8 },
        '& .MuiDialogActions-root': { justifyContent: 'flex-end', padding: '4px 8px', borderTop: `1px solid ${theme.palette.divider}` },
    };
}
