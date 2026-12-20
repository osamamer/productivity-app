import React from 'react';
import { Box, Tooltip, Typography } from '@mui/material';
import {
    Area,
    AreaChart,
    CartesianGrid,
    ReferenceLine,
    ResponsiveContainer,
    Tooltip as ChartTooltip,
    XAxis,
    YAxis,
} from 'recharts';
import { Theme } from '@mui/material/styles';
import { format, parseISO } from 'date-fns';
import { formatDurationValue } from '../../services/utils/statValues';
import { StatDefinition } from '../../types/Stats';
import { StatChartPoint, StatChartPointClickEvent } from './statChartTypes';
import { axisPosition, durationAxis } from './statChartAxisUtils';
import { statChartTooltipSlotProps, statValueChangeTransition } from './statChartStyles';
import { StatValueAxisLabels } from './StatValueAxisLabels';
import { StatChartTooltip } from './StatChartTooltip';

const PLOT_HEIGHT = 188;

interface Props {
    definition: StatDefinition;
    points: StatChartPoint[];
    /** Days shown; a week is drawn as bars, anything longer as a trend. */
    dateRange: number;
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

export function DurationStatChart(props: Props) {
    return props.dateRange <= 7 ? <WeekDurationBars {...props} /> : <DurationTrend {...props} />;
}

/** A week of durations as bars on an hours-and-minutes axis; any past day opens the editor. */
function WeekDurationBars({ definition, points, theme, onPointClick, onDateContextMenu }: Props) {
    const target = targetValue(definition);
    const axis = durationAxis(points.flatMap(point => point.value === undefined ? [] : [point.value]), target);
    const position = (value: number) => axisPosition(axis, value);

    return (
        <Box sx={{ display: 'grid', gridTemplateColumns: '52px minmax(0, 1fr)', gap: 1, pb: 3 }}>
            <StatValueAxisLabels ticks={axis.ticks} position={position} format={formatDurationValue} height={PLOT_HEIGHT} />
            <Box sx={{ position: 'relative', height: PLOT_HEIGHT, borderBottom: 1, borderColor: 'divider' }}>
                {axis.ticks.map(value => (
                    <Box key={value} sx={{ position: 'absolute', left: 0, right: 0, bottom: `${position(value)}%`, borderTop: 1, borderColor: 'divider', opacity: 0.72 }} />
                ))}
                {target !== undefined && (
                    <Box
                        aria-label={`Target ${formatDurationValue(target)}`}
                        sx={{ position: 'absolute', left: 0, right: 0, bottom: `${position(target)}%`, borderTop: '2px dashed', borderColor: 'success.main', opacity: 0.75 }}
                    />
                )}
                <Box sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'stretch', gap: 0.75, px: 0.5 }}>
                    {points.map(point => {
                        const day = format(parseISO(point.date), 'EEEE, MMM d');
                        return (
                            <Box key={point.date} sx={{ minWidth: 0, flex: 1, position: 'relative', display: 'flex', justifyContent: 'center' }}>
                                {point.value !== undefined ? (
                                    <Tooltip title={`${day}: ${formatDurationValue(point.value)}`} arrow slotProps={statChartTooltipSlotProps}>
                                        <Box
                                            role={onPointClick ? 'button' : undefined}
                                            aria-label={`${day}: ${formatDurationValue(point.value)}`}
                                            onClick={onPointClick ? event => onPointClick(point, event) : undefined}
                                            onContextMenu={onDateContextMenu ? event => {
                                                event.preventDefault();
                                                event.stopPropagation();
                                                onDateContextMenu(point.date, event);
                                            } : undefined}
                                            sx={{
                                                width: '100%',
                                                height: '100%',
                                                display: 'flex',
                                                alignItems: 'flex-end',
                                                justifyContent: 'center',
                                                cursor: onPointClick ? 'pointer' : 'default',
                                                '&:hover > *': { filter: 'brightness(1.16)' },
                                            }}
                                        >
                                            <Box
                                                data-testid={`duration-bar-${point.date}`}
                                                data-stat-day={point.date}
                                                sx={[
                                                    {
                                                        width: 'clamp(3px, 14%, 6px)',
                                                        height: `${position(point.value)}%`,
                                                        minHeight: 3,
                                                        borderRadius: '6px 6px 1px 1px',
                                                        bgcolor: theme.palette.primary.main,
                                                    },
                                                    statValueChangeTransition('height'),
                                                ]}
                                            />
                                        </Box>
                                    </Tooltip>
                                ) : onPointClick && (
                                    <Box
                                        role="button"
                                        aria-label={`${day}: not logged, click to log`}
                                        title="Click to log"
                                        onClick={event => onPointClick(point, event)}
                                        sx={{ position: 'absolute', inset: 0, borderRadius: 1, cursor: 'pointer', '&:hover': { bgcolor: 'action.hover' } }}
                                    />
                                )}
                                <Typography
                                    variant="caption"
                                    color="text.secondary"
                                    sx={{ position: 'absolute', top: 'calc(100% + 4px)', left: '50%', transform: 'translateX(-50%)', fontSize: 10, whiteSpace: 'nowrap' }}
                                >
                                    {format(parseISO(point.date), 'EEE')}
                                </Typography>
                            </Box>
                        );
                    })}
                </Box>
            </Box>
        </Box>
    );
}

function DurationTrend({ definition, points, dateRange, theme }: Props) {
    const color = theme.palette.primary.main;
    const target = targetValue(definition);
    const axis = durationAxis(points.flatMap(point => point.value === undefined ? [] : [point.value]), target);
    const gradientId = `duration-gradient-${definition.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;

    return (
        <Box sx={{ height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={points} margin={{ top: 12, right: 12, left: 0, bottom: 4 }}>
                    <defs>
                        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor={color} stopOpacity={0.3} />
                            <stop offset="95%" stopColor={color} stopOpacity={0} />
                        </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke={theme.palette.divider} strokeDasharray="3 3" />
                    <XAxis
                        dataKey="date"
                        tickFormatter={value => format(parseISO(value), dateRange >= 365 ? 'MMM' : 'MMM d')}
                        padding={{ left: 6, right: 6 }}
                        minTickGap={dateRange >= 365 ? 26 : 18}
                        tick={{ fontSize: 11, fill: theme.palette.text.secondary }}
                        tickLine={false}
                        axisLine={{ stroke: theme.palette.divider }}
                    />
                    <YAxis
                        domain={[axis.minimum, axis.maximum]}
                        ticks={axis.ticks}
                        tickFormatter={value => formatDurationValue(value)}
                        width={60}
                        tick={{ fontSize: 11, fill: theme.palette.text.secondary }}
                        tickLine={false}
                        axisLine={false}
                    />
                    <ChartTooltip
                        cursor={{ stroke: theme.palette.divider }}
                        labelFormatter={(value, payload) => payload[0]?.payload?.bucketLabel ?? format(parseISO(String(value)), 'EEEE, MMM d')}
                        content={tooltipProps => (
                            <StatChartTooltip {...tooltipProps} theme={theme} valueFormatter={value => formatDurationValue(value)} />
                        )}
                    />
                    {target !== undefined && (
                        <ReferenceLine y={target} stroke={theme.palette.success.main} strokeDasharray="6 3" strokeOpacity={0.75} strokeWidth={2} />
                    )}
                    <Area
                        type="monotone"
                        dataKey="value"
                        name={definition.name}
                        stroke={color}
                        strokeWidth={2}
                        fill={`url(#${gradientId})`}
                        dot={dateRange >= 365 ? false : { r: 3, fill: color, strokeWidth: 0 }}
                        activeDot={{ r: 5 }}
                        connectNulls
                        isAnimationActive={false}
                    />
                </AreaChart>
            </ResponsiveContainer>
        </Box>
    );
}
