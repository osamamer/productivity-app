import React from 'react';
import { Box, Tooltip, Typography } from '@mui/material';
import { Theme } from '@mui/material/styles';
import { format, parseISO } from 'date-fns';
import { StatDefinition } from '../../types/Stats';
import { formatTimeValue, timeValueToDisplayScale } from '../../services/utils/statValues';
import { StatChartPoint, StatChartPointClickEvent } from './statChartTypes';
import { statDayColor } from './statDayColor';
import { axisPosition, formatClockTick, timeAxis } from './statChartAxisUtils';
import { statChartTooltipSlotProps, statValueChangeTransition } from './statChartStyles';

const ROW_HEIGHT = 26;
const AXIS_HEIGHT = 20;
const DOT_SIZE = 10;

interface Props {
    definition: StatDefinition;
    points: StatChartPoint[];
    theme: Theme;
    onPointClick?: (point: StatChartPoint, event: StatChartPointClickEvent) => void;
    onDateContextMenu?: (date: string, event: React.MouseEvent<Element>) => void;
}

function targetValue(definition: StatDefinition): number | undefined {
    const target = definition.goodThreshold;
    return target != null
        && Number.isFinite(target)
        && definition.morality != null
        && definition.morality !== 'NEUTRAL'
        ? target
        : undefined;
}

function tickAlignment(index: number, count: number): string {
    if (index === 0) return 'translateX(0)';
    if (index === count - 1) return 'translateX(-100%)';
    return 'translateX(-50%)';
}

/**
 * A week of times of day: one row per day with a dot at the time logged, on an axis zoomed to
 * the hours that matter. Any past row opens the editor, logged or not.
 */
export function TimeStatChart({ definition, points, theme, onPointClick, onDateContextMenu }: Props) {
    const toScale = (value: number) => timeValueToDisplayScale(definition, value);
    const rawTarget = targetValue(definition);
    const target = rawTarget === undefined ? undefined : toScale(rawTarget);
    const axis = timeAxis(definition, points.flatMap(point => point.value === undefined ? [] : [toScale(point.value)]), target);
    const position = (scaleValue: number) => axisPosition(axis, scaleValue);
    const gridLines = (
        <>
            {axis.ticks.map(tick => (
                <Box key={tick} sx={{ position: 'absolute', top: 0, bottom: 0, left: `${position(tick)}%`, borderLeft: 1, borderColor: 'divider', opacity: 0.72 }} />
            ))}
            {target !== undefined && (
                <Box sx={{ position: 'absolute', top: 0, bottom: 0, left: `${position(target)}%`, borderLeft: '2px dashed', borderColor: 'success.main', opacity: 0.75 }} />
            )}
        </>
    );

    return (
        <Box
            role="group"
            aria-label={`${definition.name} for the last seven days`}
            sx={{ display: 'grid', gridTemplateColumns: '52px minmax(0, 1fr)', columnGap: 1 }}
        >
            <Box />
            <Box aria-hidden="true" sx={{ position: 'relative', height: AXIS_HEIGHT }}>
                {axis.ticks.map((tick, index) => (
                    <Typography
                        key={tick}
                        variant="caption"
                        color="text.secondary"
                        sx={{ position: 'absolute', top: 0, left: `${position(tick)}%`, transform: tickAlignment(index, axis.ticks.length), fontSize: 11, lineHeight: 1, whiteSpace: 'nowrap' }}
                    >
                        {formatClockTick(definition, tick)}
                    </Typography>
                ))}
            </Box>
            {points.map((point, index) => {
                const day = format(parseISO(point.date), 'EEEE, MMM d');
                return (
                    <React.Fragment key={point.date}>
                        <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{ height: ROW_HEIGHT, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', fontSize: 11 }}
                        >
                            {format(parseISO(point.date), 'EEE')}
                        </Typography>
                        <Box
                            role={point.value === undefined && onPointClick ? 'button' : undefined}
                            aria-label={point.value === undefined && onPointClick ? `${day}: not logged, click to log` : undefined}
                            title={point.value === undefined && onPointClick ? 'Click to log' : undefined}
                            onClick={point.value === undefined && onPointClick ? event => onPointClick(point, event) : undefined}
                            sx={{
                                position: 'relative',
                                height: ROW_HEIGHT,
                                borderTop: index === 0 ? 0 : 1,
                                borderBottom: index === points.length - 1 ? 1 : 0,
                                borderColor: 'divider',
                                cursor: point.value === undefined && onPointClick ? 'pointer' : 'default',
                                '&:hover': point.value === undefined && onPointClick ? { bgcolor: 'action.hover' } : undefined,
                            }}
                        >
                            {gridLines}
                            {point.value !== undefined && (
                                <Tooltip title={`${day}: ${formatTimeValue(point.value)}`} arrow slotProps={statChartTooltipSlotProps}>
                                    <Box
                                        role={onPointClick ? 'button' : undefined}
                                        tabIndex={onPointClick ? 0 : undefined}
                                        aria-label={`${day}: ${formatTimeValue(point.value)}`}
                                        data-testid={`time-dot-${point.date}`}
                                        data-stat-day={point.date}
                                        onClick={onPointClick ? event => onPointClick(point, event) : undefined}
                                        onKeyDown={onPointClick ? event => {
                                            if (event.key !== 'Enter' && event.key !== ' ') return;
                                            event.preventDefault();
                                            const bounds = event.currentTarget.getBoundingClientRect();
                                            onPointClick(point, { clientX: bounds.left + bounds.width / 2, clientY: bounds.top + bounds.height / 2 });
                                        } : undefined}
                                        onContextMenu={onDateContextMenu ? event => {
                                            event.preventDefault();
                                            event.stopPropagation();
                                            onDateContextMenu(point.date, event);
                                        } : undefined}
                                        sx={{
                                            position: 'absolute',
                                            top: '50%',
                                            left: `${position(toScale(point.value))}%`,
                                            width: DOT_SIZE,
                                            height: DOT_SIZE,
                                            borderRadius: '50%',
                                            bgcolor: statDayColor(definition, point.value, theme),
                                            boxShadow: `0 0 0 2px ${theme.palette.background.paper}`,
                                            transform: 'translate(-50%, -50%)',
                                            cursor: onPointClick ? 'pointer' : 'default',
                                            '&::before': { content: '""', position: 'absolute', inset: -7, borderRadius: '50%' },
                                            '&:hover': { filter: 'brightness(1.16)' },
                                            ...statValueChangeTransition('left'),
                                        }}
                                    />
                                </Tooltip>
                            )}
                        </Box>
                    </React.Fragment>
                );
            })}
        </Box>
    );
}
