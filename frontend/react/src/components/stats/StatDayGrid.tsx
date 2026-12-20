import React from 'react';
import { Box, Tooltip, Typography } from '@mui/material';
import { alpha, type Theme } from '@mui/material/styles';
import { format, parseISO } from 'date-fns';
import { StatDefinition } from '../../types/Stats';
import { formatDurationValue, formatTimeValue } from '../../services/utils/statValues';
import { StatChartPoint, StatChartPointClickEvent } from './statChartTypes';
import { dayGridWeeks, durationIntensity, timeShift, type DayGridCell } from './statDayGridUtils';
import { statChartTooltipSlotProps } from './statChartStyles';
import { statDayColor, statDayTextColor } from './statDayColor';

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

function isJudged(definition: StatDefinition): boolean {
    return definition.goodThreshold != null && (definition.morality ?? 'NEUTRAL') !== 'NEUTRAL';
}

/**
 * Days take the colour of the stat's recent circles. Only durations without a target differ: they
 * deepen with the time spent.
 */
function cellColors(definition: StatDefinition, theme: Theme, value: number | undefined, values: number[]): { bgcolor: string; color: string } {
    if (value === undefined) return { bgcolor: theme.palette.action.hover, color: theme.palette.text.secondary };
    if (definition.type === 'DURATION' && !isJudged(definition)) {
        return {
            bgcolor: alpha(theme.palette.primary.main, 0.16 + 0.56 * durationIntensity(value, values)),
            color: theme.palette.text.primary,
        };
    }
    return { bgcolor: statDayColor(definition, value, theme), color: statDayTextColor(definition, value, theme) };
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

    const legend = isJudged(definition) ? (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1, justifyContent: 'flex-end' }}>
            <Swatch color={theme.palette.success.dark} />
            <Typography variant="caption" color="text.secondary">On target</Typography>
            <Swatch color={statDayColor(definition, definition.goodThreshold!, theme)} />
            <Typography variant="caption" color="text.secondary">Close to it</Typography>
            <Swatch color={theme.palette.error.dark} />
            <Typography variant="caption" color="text.secondary">Off target</Typography>
        </Box>
    ) : definition.type === 'DURATION' ? (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1, justifyContent: 'flex-end' }}>
            <Typography variant="caption" color="text.secondary">Less</Typography>
            {[0.16, 0.35, 0.54, 0.72].map(level => <Swatch key={level} color={alpha(theme.palette.primary.main, level)} />)}
            <Typography variant="caption" color="text.secondary">More</Typography>
        </Box>
    ) : null;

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
                            data-stat-day={cell.date}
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
                                ...cellColors(definition, theme, cell.value, shown),
                                opacity: cell.date > lastLoggableDate ? 0.4 : 1,
                                cursor: cell.date > lastLoggableDate ? 'default' : 'pointer',
                                display: 'flex',
                                flexDirection: 'column',
                                justifyContent: 'space-between',
                                transition: 'filter 120ms ease, background-color 280ms ease',
                                '@media (prefers-reduced-motion: reduce)': { transition: 'none' },
                                '&:hover': cell.date > lastLoggableDate ? undefined : { filter: 'brightness(1.12)' },
                                '&:hover .stat-day-add': { opacity: 1 },
                            }}
                        >
                            <Typography variant="caption" color="inherit" sx={{ lineHeight: 1.2, opacity: 0.8 }}>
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
                            <Tooltip key={cell.date} title={label(cell)} arrow disableInteractive slotProps={statChartTooltipSlotProps}>
                                <Box
                                    data-stat-day={cell.date}
                                    role="button"
                                    aria-label={label(cell)}
                                    onClick={event => open(cell, event)}
                                    onContextMenu={contextMenu(cell)}
                                    sx={{
                                        borderRadius: '3px',
                                        ...cellColors(definition, theme, cell.value, shown),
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
