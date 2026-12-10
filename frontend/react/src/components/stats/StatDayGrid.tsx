import React from 'react';
import { Box, Tooltip, Typography } from '@mui/material';
import { alpha, type Theme } from '@mui/material/styles';
import { format, parseISO } from 'date-fns';
import { StatDefinition } from '../../types/Stats';
import { formatDurationValue, formatTimeValue } from '../../services/utils/statValues';
import { StatChartPoint, StatChartPointClickEvent } from './statChartTypes';
import { dayGridWeeks, durationIntensity, timeShift, type DayGridCell } from './statDayGridUtils';

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// Up to a month each day is a labelled tile; longer ranges become a compact heatmap.
const TILE_RANGE_DAYS = 31;

interface Props {
    definition: StatDefinition;
    points: StatChartPoint[];
    // The last day that can be logged (today); later days are shown dimmed.
    lastLoggableDate: string;
    theme: Theme;
    onPointClick: (point: StatChartPoint, event: StatChartPointClickEvent) => void;
    onDateContextMenu?: (date: string, event: React.MouseEvent<Element>) => void;
}

function formatValue(definition: StatDefinition, value: number): string {
    return definition.type === 'TIME' ? formatTimeValue(value) : formatDurationValue(value);
}

function cellColor(definition: StatDefinition, theme: Theme, value: number | undefined, values: number[]): string {
    const empty = theme.palette.mode === 'dark' ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.035)';
    if (value === undefined) return empty;
    if (definition.type === 'DURATION') {
        return alpha(theme.palette.primary.main, 0.14 + 0.62 * durationIntensity(value, values));
    }
    const shift = timeShift(definition, value, values);
    if (shift === 0) return alpha(theme.palette.primary.main, 0.22);
    const color = shift < 0 ? theme.palette.info.main : theme.palette.warning.main;
    return alpha(color, 0.2 + 0.5 * Math.abs(shift));
}

function shiftWords(definition: StatDefinition, value: number, values: number[]): string {
    if (definition.type !== 'TIME') return '';
    const shift = timeShift(definition, value, values);
    return shift === 0 ? ' · usual' : shift < 0 ? ' · earlier than usual' : ' · later than usual';
}

/**
 * Duration and time stats day by day: every day is its own cell with its value, and any past
 * day, logged or not, opens the editor, so older days can be filled in too.
 */
export function StatDayGrid({ definition, points, lastLoggableDate, theme, onPointClick, onDateContextMenu }: Props) {
    const values = new Map(points.flatMap(point => point.value === undefined ? [] : [[point.date, point.value] as [string, number]]));
    const pointsByDate = new Map(points.map(point => [point.date, point]));
    const shown = [...values.values()];
    const weeks = points.length ? dayGridWeeks(points[0].date, points[points.length - 1].date, values) : [];
    const tiles = points.length <= TILE_RANGE_DAYS;

    const open = (cell: Exclude<DayGridCell, null>, event: React.MouseEvent<HTMLElement>) => {
        if (cell.date > lastLoggableDate) return;
        const point = pointsByDate.get(cell.date) ?? { date: cell.date, value: undefined, comparisonValue: undefined, hoverTarget: 0 };
        onPointClick(point, event);
    };
    const contextMenu = (cell: Exclude<DayGridCell, null>) => onDateContextMenu
        ? (event: React.MouseEvent<HTMLElement>) => {
            if (cell.date > lastLoggableDate) return;
            event.preventDefault();
            event.stopPropagation();
            onDateContextMenu(cell.date, event);
        }
        : undefined;
    const label = (cell: Exclude<DayGridCell, null>) => {
        const day = format(parseISO(cell.date), 'EEEE, MMM d');
        if (cell.value === undefined) return cell.date > lastLoggableDate ? day : `${day}: not logged, click to log`;
        return `${day}: ${formatValue(definition, cell.value)}${shiftWords(definition, cell.value, shown)}`;
    };

    const legend = (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1, justifyContent: 'flex-end' }}>
            {definition.type === 'TIME' ? (
                <>
                    <Swatch color={alpha(theme.palette.info.main, 0.6)} />
                    <Typography variant="caption" color="text.secondary">Earlier</Typography>
                    <Swatch color={alpha(theme.palette.primary.main, 0.22)} />
                    <Typography variant="caption" color="text.secondary">Usual</Typography>
                    <Swatch color={alpha(theme.palette.warning.main, 0.6)} />
                    <Typography variant="caption" color="text.secondary">Later</Typography>
                </>
            ) : (
                <>
                    <Typography variant="caption" color="text.secondary">Less</Typography>
                    {[0.15, 0.4, 0.65, 0.76].map(level => <Swatch key={level} color={alpha(theme.palette.primary.main, level)} />)}
                    <Typography variant="caption" color="text.secondary">More</Typography>
                </>
            )}
        </Box>
    );

    if (tiles) {
        return (
            <Box>
                <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 0.5, mb: 0.5 }}>
                    {DAY_LABELS.map(day => (
                        <Typography key={day} variant="caption" color="text.secondary" textAlign="center">{day}</Typography>
                    ))}
                </Box>
                <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 0.5 }}>
                    {weeks.flat().map((cell, index) => cell === null ? <Box key={`empty-${index}`} /> : (
                        <Box
                            key={cell.date}
                            role="button"
                            aria-label={label(cell)}
                            title={label(cell)}
                            onClick={event => open(cell, event)}
                            onContextMenu={contextMenu(cell)}
                            sx={{
                                minHeight: 54,
                                borderRadius: 1.5,
                                px: 0.75,
                                py: 0.5,
                                bgcolor: cellColor(definition, theme, cell.value, shown),
                                opacity: cell.date > lastLoggableDate ? 0.4 : 1,
                                cursor: cell.date > lastLoggableDate ? 'default' : 'pointer',
                                display: 'flex',
                                flexDirection: 'column',
                                justifyContent: 'space-between',
                                transition: 'filter 120ms ease',
                                '&:hover': cell.date > lastLoggableDate ? undefined : { filter: 'brightness(1.12)' },
                                '&:hover .stat-day-add': { opacity: 1 },
                            }}
                        >
                            <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.2 }}>
                                {format(parseISO(cell.date), 'd')}
                            </Typography>
                            {cell.value !== undefined ? (
                                <Typography variant="body2" fontWeight={600} sx={{ lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {formatValue(definition, cell.value)}
                                </Typography>
                            ) : cell.date <= lastLoggableDate && (
                                <Typography className="stat-day-add" variant="body2" color="text.secondary" sx={{ opacity: 0, transition: 'opacity 120ms ease', lineHeight: 1.2 }}>
                                    + Log
                                </Typography>
                            )}
                        </Box>
                    ))}
                </Box>
                {legend}
            </Box>
        );
    }

    return (
        <Box>
            <Box sx={{ display: 'flex', gap: '3px', overflowX: 'auto', pb: 0.5 }}>
                <Box sx={{ display: 'grid', gridTemplateRows: 'repeat(7, 1fr)', gap: '3px', pr: 0.5 }}>
                    {DAY_LABELS.map((day, index) => (
                        <Typography key={day} variant="caption" color="text.secondary" sx={{ fontSize: 10, lineHeight: '16px', visibility: index % 2 === 1 ? 'visible' : 'hidden' }}>
                            {day}
                        </Typography>
                    ))}
                </Box>
                {weeks.map((week, weekIndex) => (
                    <Box key={weekIndex} sx={{ display: 'grid', gridTemplateRows: 'repeat(7, 16px)', gap: '3px', flex: '1 0 12px', maxWidth: 22 }}>
                        {week.map((cell, dayIndex) => cell === null ? <Box key={dayIndex} /> : (
                            <Tooltip key={cell.date} title={label(cell)} arrow disableInteractive>
                                <Box
                                    role="button"
                                    aria-label={label(cell)}
                                    onClick={event => open(cell, event)}
                                    onContextMenu={contextMenu(cell)}
                                    sx={{
                                        borderRadius: '3px',
                                        bgcolor: cellColor(definition, theme, cell.value, shown),
                                        opacity: cell.date > lastLoggableDate ? 0.4 : 1,
                                        cursor: cell.date > lastLoggableDate ? 'default' : 'pointer',
                                        '&:hover': cell.date > lastLoggableDate ? undefined : { outline: `1px solid ${theme.palette.text.secondary}` },
                                    }}
                                />
                            </Tooltip>
                        ))}
                    </Box>
                ))}
            </Box>
            {legend}
        </Box>
    );
}

function Swatch({ color }: { color: string }) {
    return <Box sx={{ width: 12, height: 12, borderRadius: '3px', bgcolor: color }} />;
}
