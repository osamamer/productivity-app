import type { ReactNode } from 'react';
import { Button, ButtonGroup, IconButton, Stack, Typography } from '@mui/material';
import type { SxProps, Theme } from '@mui/material/styles';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';

export type CalendarTimeframe = 'day' | 'week' | 'month';

interface CalendarHeaderProps {
    title: string;
    activeView: CalendarTimeframe;
    todayDisabled?: boolean;
    previousLabel: string;
    nextLabel: string;
    onPrevious: () => void;
    onNext: () => void;
    onToday: () => void;
    onSelectView: (view: CalendarTimeframe) => void;
    showDayView?: boolean;
    actions?: ReactNode;
    sx?: SxProps<Theme>;
}

/** Shared navigation and Day / Week / Month switcher across all calendar views. */
export function CalendarHeader({
    title,
    activeView,
    todayDisabled = false,
    previousLabel,
    nextLabel,
    onPrevious,
    onNext,
    onToday,
    onSelectView,
    showDayView = true,
    actions,
    sx,
}: CalendarHeaderProps) {
    return (
        <Stack direction="row" alignItems="center" spacing={1} flexWrap="wrap" useFlexGap sx={sx}>
            <IconButton aria-label={previousLabel} onClick={onPrevious}><ChevronLeftRoundedIcon /></IconButton>
            <IconButton aria-label={nextLabel} onClick={onNext}><ChevronRightRoundedIcon /></IconButton>
            <Button size="small" variant="outlined" disabled={todayDisabled} onClick={onToday}>Today</Button>
            <Typography variant="h5" fontWeight={700} sx={{ flex: 1, minWidth: 200, ml: 1 }}>{title}</Typography>
            {actions}
            <ButtonGroup size="small" aria-label="Calendar view">
                {showDayView && (
                    <Button
                        variant={activeView === 'day' ? 'contained' : 'outlined'}
                        aria-pressed={activeView === 'day'}
                        onClick={activeView === 'day' ? undefined : () => onSelectView('day')}
                    >
                        Day
                    </Button>
                )}
                <Button
                    variant={activeView === 'week' ? 'contained' : 'outlined'}
                    aria-pressed={activeView === 'week'}
                    onClick={activeView === 'week' ? undefined : () => onSelectView('week')}
                >
                    Week
                </Button>
                <Button
                    variant={activeView === 'month' ? 'contained' : 'outlined'}
                    aria-pressed={activeView === 'month'}
                    onClick={activeView === 'month' ? undefined : () => onSelectView('month')}
                >
                    Month
                </Button>
            </ButtonGroup>
        </Stack>
    );
}
