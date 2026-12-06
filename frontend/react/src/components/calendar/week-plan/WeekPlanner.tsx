import { MouseEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Button, ButtonBase, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import AutoFixHighRoundedIcon from '@mui/icons-material/AutoFixHighRounded';
import { addMinutes, format, isSameDay } from 'date-fns';
import type { Task } from '../../../types/Task';
import type { StatDefinition } from '../../../types/Stats';
import {
    BusyBlock, CalendarItem, PLAN_DAY_END_HOUR, PLAN_DAY_START_HOUR, PLAN_SLOT_MINUTES, PLANNED_BLOCK_MINUTES,
    PlannedStat, busyBlocks, changedTimesByStat, countChanges, editablePlan, fillFreeTime, fixedPlan,
    layoutLanes, planKey, plannableStats, weekDays,
} from './weekPlan';

const SLOT_HEIGHT = 22;
const HOUR_HEIGHT = SLOT_HEIGHT * (60 / PLAN_SLOT_MINUTES);
const GRID_HEIGHT = (PLAN_DAY_END_HOUR - PLAN_DAY_START_HOUR) * HOUR_HEIGHT;
const STAT_COLORS = ['#22c55e', '#3b82f6', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6', '#ef4444', '#84cc16'];

interface Props {
    weekStart: Date;
    items: CalendarItem[];
    tasks: Task[];
    statDefinitions: StatDefinition[];
    onClose: () => void;
    /** Called with every changed stat's full list of times; the planner closes right after. */
    onSave: (weekStartDate: string, timesByStat: Record<string, string[]>) => void;
}

type PlannerBlock = BusyBlock & { kind: 'busy' | 'planned' | 'fixed'; statId?: string; at?: string };

function minutesIntoGrid(date: Date): number {
    return (date.getHours() - PLAN_DAY_START_HOUR) * 60 + date.getMinutes();
}

/**
 * The calendar's week as a planning board: the week's events stay in view as grey busy time while
 * stats are placed on it. Pick a stat, click a time to place it, click a placed stat to take it
 * away. Nothing is saved until Save plan.
 */
export function WeekPlanner({ weekStart, items, tasks, statDefinitions, onClose, onSave }: Props) {
    const theme = useTheme();
    const [now] = useState(() => new Date());
    const stats = useMemo(() => plannableStats(statDefinitions), [statDefinitions]);
    const colorOf = useMemo(() => new Map(stats.map((stat, index) => [stat.id, STAT_COLORS[index % STAT_COLORS.length]])), [stats]);
    const nameOf = useMemo(() => new Map(stats.map(stat => [stat.id, stat.name])), [stats]);
    const original = useMemo(() => editablePlan(tasks, stats, weekStart, now), [tasks, stats, weekStart, now]);
    const fixed = useMemo(() => fixedPlan(tasks, stats, weekStart, now), [tasks, stats, weekStart, now]);
    const [draft, setDraft] = useState<PlannedStat[]>(original);
    const [selectedStatId, setSelectedStatId] = useState<string | null>(stats[0]?.id ?? null);
    const scrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const scroller = scrollRef.current;
        if (scroller) scroller.scrollTop = Math.max(0, (8 - PLAN_DAY_START_HOUR) * HOUR_HEIGHT);
    }, []);

    // Stat tasks are drawn as planned stats, so they are not busy time too.
    const planTaskIds = useMemo(() => {
        const statSeries = new Set(stats.flatMap(stat => stat.recurringTaskSeriesId ? [stat.recurringTaskSeriesId] : []));
        return new Set(tasks
            .filter(task => (task.linkedStatDefinitionId && nameOf.has(task.linkedStatDefinitionId))
                || (task.taskSeriesId && statSeries.has(task.taskSeriesId)))
            .map(task => task.taskId));
    }, [tasks, stats, nameOf]);
    const busy = useMemo(() => busyBlocks(items, weekStart, planTaskIds), [items, weekStart, planTaskIds]);
    const changes = countChanges(original, draft);
    const days = weekDays(weekStart);

    const countFor = (statId: string) => [...draft, ...fixed].filter(item => item.statId === statId).length;

    const save = () => {
        if (changes === 0) return;
        onSave(format(weekStart, 'yyyy-MM-dd'), changedTimesByStat(original, draft));
    };

    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && changes === 0) onClose();
            const onControl = event.target instanceof HTMLElement && event.target.closest('button, input, [role="button"]');
            if (event.key === 'Enter' && changes > 0 && !onControl) save();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    });

    const place = (day: Date, event: MouseEvent<HTMLElement>) => {
        if (!selectedStatId) return;
        const offset = event.clientY - event.currentTarget.getBoundingClientRect().top;
        const slot = Math.floor(offset / SLOT_HEIGHT);
        const start = addMinutes(day, PLAN_DAY_START_HOUR * 60 + slot * PLAN_SLOT_MINUTES);
        if (start <= now) return;
        const item = { statId: selectedStatId, at: planKey(start) };
        setDraft(current => current.some(other => other.statId === item.statId && other.at === item.at)
            ? current : [...current, item]);
    };

    const remove = (item: PlannedStat) => setDraft(current => current
        .filter(other => !(other.statId === item.statId && other.at === item.at)));

    const blocksFor = (day: Date): PlannerBlock[] => [
        ...busy.filter(block => isSameDay(block.start, day)).map(block => ({ ...block, kind: 'busy' as const })),
        ...draft.filter(item => isSameDay(new Date(item.at), day)).map(item => {
            const start = new Date(item.at);
            return { id: `p-${item.statId}-${item.at}`, title: nameOf.get(item.statId) ?? '', start, end: addMinutes(start, PLANNED_BLOCK_MINUTES), kind: 'planned' as const, statId: item.statId, at: item.at };
        }),
        ...fixed.filter(item => isSameDay(new Date(item.at), day)).map(item => {
            const start = new Date(item.at);
            return { id: `f-${item.statId}-${item.at}`, title: nameOf.get(item.statId) ?? '', start, end: addMinutes(start, PLANNED_BLOCK_MINUTES), kind: 'fixed' as const, statId: item.statId };
        }),
    ];

    const busyFill = alpha(theme.palette.text.primary, theme.palette.mode === 'dark' ? 0.08 : 0.06);
    const line = alpha(theme.palette.text.primary, theme.palette.mode === 'dark' ? 0.08 : 0.07);

    return (
        <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }} data-testid="week-planner">
            <Stack direction="row" alignItems="center" spacing={1} sx={{ px: 1, pb: 1 }}>
                <Typography variant="h6" fontWeight={700} sx={{ flex: 1 }}>
                    Plan the week of {format(weekStart, 'MMM d')}
                </Typography>
                <Tooltip title="Back to the calendar">
                    <IconButton aria-label="Back to the calendar" onClick={onClose}><CloseRoundedIcon /></IconButton>
                </Tooltip>
            </Stack>
            <Box sx={{ display: 'flex', flex: 1, minHeight: 0, gap: 1.5 }}>
                <Box sx={{ width: 210, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 0.75, overflowY: 'auto' }}>
                    <Typography variant="caption" color="text.secondary" sx={{ px: 0.5 }}>
                        Pick a stat, then click a time
                    </Typography>
                    {stats.length === 0 && (
                        <Typography variant="body2" color="text.secondary" sx={{ px: 0.5 }}>
                            Yes/no stats can be planned here. Create one on the Stats page first.
                        </Typography>
                    )}
                    {stats.map(stat => {
                        const selected = stat.id === selectedStatId;
                        const color = colorOf.get(stat.id)!;
                        const count = countFor(stat.id);
                        return (
                            <ButtonBase
                                key={stat.id}
                                onClick={() => setSelectedStatId(stat.id)}
                                aria-pressed={selected}
                                sx={{
                                    justifyContent: 'flex-start', gap: 1, px: 1.25, py: 1, borderRadius: 1.5, textAlign: 'left',
                                    border: `1px solid ${selected ? color : theme.palette.divider}`,
                                    bgcolor: selected ? alpha(color, 0.12) : 'transparent',
                                    transition: 'background-color 140ms ease, border-color 140ms ease',
                                }}
                            >
                                <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: color, flexShrink: 0 }} />
                                <Typography variant="body2" fontWeight={selected ? 700 : 500} sx={{ flex: 1, minWidth: 0 }} noWrap>{stat.name}</Typography>
                                <Typography variant="caption" color="text.secondary">{count}×</Typography>
                            </ButtonBase>
                        );
                    })}
                    {selectedStatId && (
                        <Button
                            size="small"
                            startIcon={<AutoFixHighRoundedIcon />}
                            onClick={() => setDraft(current => fillFreeTime(selectedStatId, current, fixed, busy, weekStart, now))}
                            sx={{ alignSelf: 'flex-start', mt: 0.5 }}
                        >
                            Fill free time
                        </Button>
                    )}
                </Box>
                <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
                    <Box sx={{ display: 'grid', gridTemplateColumns: '44px repeat(7, minmax(0, 1fr))', pb: 0.5 }}>
                        <Box />
                        {days.map(day => (
                            <Typography
                                key={day.toISOString()}
                                variant="caption"
                                textAlign="center"
                                fontWeight={isSameDay(day, now) ? 800 : 600}
                                color={isSameDay(day, now) ? 'primary' : 'text.secondary'}
                            >
                                {format(day, 'EEE d')}
                            </Typography>
                        ))}
                    </Box>
                    <Box ref={scrollRef} sx={{ flex: 1, minHeight: 0, overflowY: 'auto' }}>
                        <Box sx={{ display: 'grid', gridTemplateColumns: '44px repeat(7, minmax(0, 1fr))', height: GRID_HEIGHT, position: 'relative' }}>
                            <Box sx={{ position: 'relative' }}>
                                {Array.from({ length: PLAN_DAY_END_HOUR - PLAN_DAY_START_HOUR }, (_, index) => (
                                    <Typography key={index} variant="caption" color="text.secondary" sx={{ position: 'absolute', top: index * HOUR_HEIGHT - 7, right: 6, fontSize: 10 }}>
                                        {index === 0 ? '' : format(new Date(2000, 0, 1, PLAN_DAY_START_HOUR + index), 'h a')}
                                    </Typography>
                                ))}
                            </Box>
                            {days.map(day => {
                                const pastHeight = isSameDay(day, now)
                                    ? Math.max(0, Math.min(GRID_HEIGHT, minutesIntoGrid(now) / 60 * HOUR_HEIGHT))
                                    : day < now ? GRID_HEIGHT : 0;
                                return (
                                    <Box
                                        key={day.toISOString()}
                                        data-testid={`plan-day-${format(day, 'yyyy-MM-dd')}`}
                                        onClick={event => place(day, event)}
                                        sx={{
                                            position: 'relative',
                                            borderLeft: `1px solid ${line}`,
                                            cursor: selectedStatId ? 'copy' : 'default',
                                            backgroundImage: `repeating-linear-gradient(to bottom, ${line} 0, ${line} 1px, transparent 1px, transparent ${HOUR_HEIGHT}px)`,
                                        }}
                                    >
                                        {pastHeight > 0 && (
                                            <Box sx={{ position: 'absolute', inset: 0, height: pastHeight, bgcolor: alpha(theme.palette.text.primary, 0.03), pointerEvents: 'none' }} />
                                        )}
                                        {layoutLanes(blocksFor(day)).map(({ block, lane, lanes }) => {
                                            const top = Math.max(0, minutesIntoGrid(block.start)) / 60 * HOUR_HEIGHT;
                                            const height = Math.max(SLOT_HEIGHT - 2, (block.end.getTime() - block.start.getTime()) / 3_600_000 * HOUR_HEIGHT - 2);
                                            const color = block.statId ? colorOf.get(block.statId)! : undefined;
                                            const planned = block.kind === 'planned';
                                            return (
                                                <Box
                                                    key={block.id}
                                                    role={planned ? 'button' : undefined}
                                                    aria-label={planned ? `Remove ${block.title} at ${format(block.start, 'EEE h:mm a')}` : undefined}
                                                    title={planned ? 'Click to remove' : block.kind === 'fixed' ? `${block.title} (already set)` : block.title}
                                                    onClick={event => {
                                                        if (!planned) return;
                                                        event.stopPropagation();
                                                        remove({ statId: block.statId!, at: block.at! });
                                                    }}
                                                    sx={{
                                                        position: 'absolute',
                                                        top,
                                                        height: Math.min(height, GRID_HEIGHT - top),
                                                        left: `calc(${(lane / lanes) * 100}% + 2px)`,
                                                        width: `calc(${100 / lanes}% - 4px)`,
                                                        borderRadius: 1,
                                                        px: 0.75,
                                                        py: 0.25,
                                                        overflow: 'hidden',
                                                        fontSize: 11,
                                                        lineHeight: 1.3,
                                                        pointerEvents: block.kind === 'busy' ? 'none' : 'auto',
                                                        cursor: planned ? 'pointer' : 'default',
                                                        ...(block.kind === 'busy' ? {
                                                            bgcolor: busyFill,
                                                            color: 'text.secondary',
                                                        } : {
                                                            bgcolor: alpha(color!, planned ? 0.16 : 0.08),
                                                            border: `1px ${planned ? 'dashed' : 'solid'} ${alpha(color!, planned ? 0.7 : 0.35)}`,
                                                            borderLeft: `3px solid ${color}`,
                                                            color: 'text.primary',
                                                            fontWeight: 600,
                                                            opacity: planned ? 1 : 0.7,
                                                            '&:hover': planned ? { bgcolor: alpha(color!, 0.26) } : undefined,
                                                        }),
                                                    }}
                                                >
                                                    {block.title}
                                                    {block.kind !== 'busy' && (
                                                        <Box component="span" sx={{ display: 'block', fontWeight: 400, color: 'text.secondary' }}>
                                                            {format(block.start, 'h:mm a')}
                                                        </Box>
                                                    )}
                                                </Box>
                                            );
                                        })}
                                    </Box>
                                );
                            })}
                        </Box>
                    </Box>
                </Box>
            </Box>
            <Stack
                direction="row"
                alignItems="center"
                spacing={1}
                sx={{ mt: 1, px: 1.5, py: 1, borderRadius: 2, border: `1px solid ${theme.palette.divider}`, bgcolor: alpha(theme.palette.background.paper, 0.6) }}
            >
                <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>
                    {changes === 0 ? 'No changes yet' : `${changes} change${changes === 1 ? '' : 's'}, saved as tasks for each stat`}
                </Typography>
                <Button onClick={() => setDraft(original)} disabled={changes === 0}>Discard</Button>
                <Button variant="contained" onClick={save} disabled={changes === 0}>Save plan</Button>
            </Stack>
        </Box>
    );
}
