import { MouseEvent, PointerEvent as ReactPointerEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    Alert, Autocomplete, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogContentText,
    IconButton, MenuItem, Select, Stack, TextField, Tooltip, Typography,
} from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import UndoRoundedIcon from '@mui/icons-material/UndoRounded';
import RedoRoundedIcon from '@mui/icons-material/RedoRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import RepeatRoundedIcon from '@mui/icons-material/RepeatRounded';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import ScheduleRoundedIcon from '@mui/icons-material/ScheduleRounded';
import { addDays, addMinutes, format, isSameDay } from 'date-fns';
import type { Task } from '../../../types/Task';
import type { StatDefinition } from '../../../types/Stats';
import {
    BusyBlock, CalendarItem, DEFAULT_PLAN_DURATION, DURATION_CHOICES, DraftStat, FixedReason, FixedStat,
    MIN_PLAN_DURATION, PLAN_DAY_END_HOUR, PLAN_DAY_START_HOUR, PLAN_SLOT_MINUTES, PlannedItemPayload,
    allDayEvents, busyBlocks, changedItemsByStat, countChanges, editablePlan, fillFreeTime, fixedPlan,
    formatDuration, layoutLanes, overlapping, planKey, plannableStats, plannedBlock, statColor, weekDays,
} from './weekPlan';

/** Height of one 15-minute slot. */
export const PLAN_SLOT_HEIGHT = 12;
const HOUR_HEIGHT = PLAN_SLOT_HEIGHT * (60 / PLAN_SLOT_MINUTES);
const GRID_MINUTES = (PLAN_DAY_END_HOUR - PLAN_DAY_START_HOUR) * 60;
const GRID_HEIGHT = GRID_MINUTES / 60 * HOUR_HEIGHT;
const GUTTER = 44;
const DRAG_THRESHOLD_PX = 4;
const RECENT_LIMIT = 3;

interface Props {
    weekStart: Date;
    items: CalendarItem[];
    tasks: Task[];
    statDefinitions: StatDefinition[];
    onClose: () => void;
    /** Saves every changed stat's full plan; the planner stays open until it resolves and shows a rejection. */
    onSave: (weekStartDate: string, itemsByStat: Record<string, PlannedItemPayload[]>) => Promise<void>;
    /** Moves the planner to another week; only called once unsaved changes are dealt with. */
    onChangeWeek?: (weekStart: Date) => void;
}

type PlannerBlock = BusyBlock & (
    | { kind: 'busy' }
    | { kind: 'planned'; item: DraftStat }
    | { kind: 'fixed'; item: FixedStat }
);

interface Slot {
    day: number;
    minutes: number;
}

interface Drag {
    id: string;
    mode: 'move' | 'resize';
    origin: DraftStat;
    startX: number;
    startY: number;
    /** Minutes between the block's start and the slot it was grabbed at. */
    grab: number;
    moved: boolean;
    target: { day: number; minutes: number; duration: number };
}

function minutesIntoGrid(date: Date): number {
    return (date.getHours() - PLAN_DAY_START_HOUR) * 60 + date.getMinutes();
}

function slotMinutes(event: { clientY: number; currentTarget: Element }): number {
    if (!Number.isFinite(event.clientY)) return 0;
    const offset = event.clientY - event.currentTarget.getBoundingClientRect().top;
    const minutes = Math.floor(offset / PLAN_SLOT_HEIGHT) * PLAN_SLOT_MINUTES;
    return Math.max(0, Math.min(GRID_MINUTES - PLAN_SLOT_MINUTES, minutes));
}

function timeRange(start: Date, minutes: number): string {
    return `${format(start, 'h:mm')}–${format(addMinutes(start, minutes), 'h:mm a')}`;
}

function isTyping(target: EventTarget | null): boolean {
    return target instanceof HTMLElement && Boolean(target.closest('input, textarea, [contenteditable="true"], [role="listbox"]'));
}

const FIXED_HINT: Record<FixedReason, string> = {
    done: 'done',
    past: 'already past',
    repeat: 'part of its weekly repeat, change it on the Stats page',
};

/**
 * The calendar's week as a planning board. The week's events stay in view as grey busy time while
 * stats are placed on it: pick a stat and a duration, then click a free time. Planned stats can be
 * dragged to another time or day, stretched from their bottom edge, and removed with ×. Nothing is
 * saved until Save.
 */
export function WeekPlanner({ weekStart, items, tasks, statDefinitions, onClose, onSave, onChangeWeek }: Props) {
    const theme = useTheme();
    const [openedAt] = useState(() => new Date());
    const [now, setNow] = useState(openedAt);
    useEffect(() => {
        const timer = window.setInterval(() => setNow(new Date()), 60_000);
        return () => window.clearInterval(timer);
    }, []);

    const stats = useMemo(() => plannableStats(statDefinitions), [statDefinitions]);
    const nameOf = useMemo(() => new Map(stats.map(stat => [stat.id, stat.name])), [stats]);
    const statById = useMemo(() => new Map(stats.map(stat => [stat.id, stat])), [stats]);
    // Frozen when the planner opens, so a background refresh can't pull the plan out from under an edit.
    const [original] = useState(() => editablePlan(tasks, stats, weekStart, openedAt));
    const fixed = useMemo(() => fixedPlan(tasks, stats, weekStart, openedAt), [tasks, stats, weekStart, openedAt]);

    const [history, setHistory] = useState<{ stack: DraftStat[][]; index: number }>({ stack: [original], index: 0 });
    const draft = history.stack[history.index];
    const commit = useCallback((next: DraftStat[] | ((current: DraftStat[]) => DraftStat[])) => {
        setHistory(current => {
            const present = current.stack[current.index];
            const value = typeof next === 'function' ? next(present) : next;
            if (value === present) return current;
            return { stack: [...current.stack.slice(0, current.index + 1), value], index: current.index + 1 };
        });
    }, []);
    const canUndo = history.index > 0;
    const canRedo = history.index < history.stack.length - 1;
    const undo = () => setHistory(current => ({ ...current, index: Math.max(0, current.index - 1) }));
    const redo = () => setHistory(current => ({ ...current, index: Math.min(current.stack.length - 1, current.index + 1) }));

    const nextId = useRef(0);
    const newId = useCallback(() => { nextId.current += 1; return `new-${nextId.current}`; }, []);

    const plannedCount = useMemo(() => {
        const counts = new Map<string, number>();
        [...draft, ...fixed].forEach(item => counts.set(item.statId, (counts.get(item.statId) ?? 0) + 1));
        return counts;
    }, [draft, fixed]);
    const [recentIds, setRecentIds] = useState<string[]>(() => {
        const counts = new Map<string, number>();
        [...original, ...fixed].forEach(item => counts.set(item.statId, (counts.get(item.statId) ?? 0) + 1));
        return [...counts.entries()].sort((left, right) => right[1] - left[1]).map(([id]) => id)
            .filter(id => stats.some(stat => stat.id === id));
    });
    const [selectedStatId, setSelectedStatId] = useState<string | null>(() => recentIds[0] ?? stats[0]?.id ?? null);
    const selectStat = (statId: string) => {
        setSelectedStatId(statId);
        setRecentIds(current => [statId, ...current.filter(id => id !== statId)].slice(0, RECENT_LIMIT + 1));
    };
    // Stats already in this week come first; otherwise the Stats page order is kept.
    const statOptions = useMemo(() => {
        const planned = (stat: StatDefinition) => (plannedCount.get(stat.id) ? 1 : 0);
        return [...stats].sort((left, right) => planned(right) - planned(left));
    }, [stats, plannedCount]);
    const recentChips = recentIds.filter(id => id !== selectedStatId && statById.has(id)).slice(0, RECENT_LIMIT);

    const [duration, setDuration] = useState(DEFAULT_PLAN_DURATION);
    const [hover, setHover] = useState<Slot | null>(null);
    const [drag, setDrag] = useState<Drag | null>(null);
    const suppressClick = useRef(false);
    const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
    const [confirm, setConfirm] = useState<{ message: string; action: () => void } | null>(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const scrollRef = useRef<HTMLDivElement>(null);
    const pickerRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        const scroller = scrollRef.current;
        if (!scroller) return;
        const anchorHour = now >= weekStart && now < addDays(weekStart, 7) ? Math.max(8, now.getHours() - 1) : 8;
        scroller.scrollTop = Math.max(0, (Math.min(anchorHour, PLAN_DAY_END_HOUR - 4) - PLAN_DAY_START_HOUR) * HOUR_HEIGHT);
        // Only when the planner opens.
        // eslint-disable-next-line react-hooks/exhaustive-deps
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
    const allDay = useMemo(() => allDayEvents(items, weekStart), [items, weekStart]);
    const changes = countChanges(original, draft);
    const days = weekDays(weekStart);
    const weekLabel = `${format(weekStart, 'MMM d')} – ${format(addDays(weekStart, 6), isSameDayMonth(weekStart) ? 'd' : 'MMM d')}`;
    const canGoBack = weekStart > now;

    const startOf = (day: number, minutes: number) => addMinutes(days[day], PLAN_DAY_START_HOUR * 60 + minutes);
    const titleOf = (statId: string) => nameOf.get(statId) ?? 'Stat';
    /** Everything already on the board except the block with `skipId`, for overlap warnings. */
    const takenBlocks = (skipId?: string): BusyBlock[] => [
        ...busy,
        ...draft.filter(item => item.id !== skipId).map(item => plannedBlock(item, titleOf(item.statId))),
        ...fixed.map(item => plannedBlock(item, titleOf(item.statId))),
    ];

    const save = async () => {
        if (changes === 0 || saving) return;
        setSaving(true);
        setError(null);
        try {
            await onSave(format(weekStart, 'yyyy-MM-dd'), changedItemsByStat(original, draft));
        } catch (saveError) {
            setError(saveError instanceof Error && saveError.message ? saveError.message : "Couldn't save the plan.");
            setSaving(false);
        }
    };

    const guard = (action: () => void) => {
        if (changes === 0) { action(); return; }
        setConfirm({ message: `Discard ${changes} unsaved change${changes === 1 ? '' : 's'}?`, action });
    };
    const requestClose = () => guard(onClose);
    const changeWeek = (offset: number) => {
        if (!onChangeWeek) return;
        guard(() => onChangeWeek(addDays(weekStart, offset * 7)));
    };

    const removeItem = (id: string) => {
        commit(current => current.some(item => item.id === id) ? current.filter(item => item.id !== id) : current);
        setSelectedBlockId(current => current === id ? null : current);
    };

    const onKeyDown = (event: KeyboardEvent) => {
        if (confirm) return;
        const typing = isTyping(event.target);
        const mod = event.ctrlKey || event.metaKey;
        if (event.key === 'Escape') {
            if (drag) setDrag(null);
            else if (selectedBlockId) setSelectedBlockId(null);
            else if (!typing) requestClose();
            return;
        }
        if (typing) return;
        if (mod && event.key.toLowerCase() === 'z') {
            event.preventDefault();
            if (event.shiftKey) redo(); else undo();
        } else if (mod && event.key.toLowerCase() === 'y') {
            event.preventDefault();
            redo();
        } else if (mod && event.key.toLowerCase() === 's') {
            event.preventDefault();
            void save();
        } else if ((event.key === 'Delete' || event.key === 'Backspace') && selectedBlockId) {
            event.preventDefault();
            removeItem(selectedBlockId);
        } else if (event.key === '/' && pickerRef.current) {
            event.preventDefault();
            pickerRef.current.focus();
        }
    };
    const keyHandler = useRef(onKeyDown);
    keyHandler.current = onKeyDown;
    useEffect(() => {
        const listener = (event: KeyboardEvent) => keyHandler.current(event);
        window.addEventListener('keydown', listener);
        return () => window.removeEventListener('keydown', listener);
    }, []);

    // A drag ends wherever the pointer is let go, even outside the board.
    useEffect(() => {
        if (!drag) return;
        const finish = () => {
            setDrag(null);
            if (!drag.moved) {
                if (drag.mode === 'move') setSelectedBlockId(drag.id);
                return;
            }
            suppressClick.current = true;
            const start = startOf(drag.target.day, drag.target.minutes);
            if (start <= now) return;
            commit(current => current.map(item => item.id === drag.id
                ? { ...item, at: planKey(start), duration: drag.target.duration }
                : item));
            setSelectedBlockId(drag.id);
        };
        window.addEventListener('pointerup', finish);
        return () => window.removeEventListener('pointerup', finish);
    });

    const onColumnMove = (day: number, event: ReactPointerEvent<HTMLElement>) => {
        const minutes = slotMinutes(event);
        if (!drag) {
            // Over a stat already placed, a click selects it rather than placing another.
            if (event.target instanceof Element && event.target.closest('[data-plan-block]')) {
                setHover(null);
                return;
            }
            setHover(current => current?.day === day && current.minutes === minutes ? current : { day, minutes });
            return;
        }
        const moved = drag.moved || Math.abs(event.clientX - drag.startX) > DRAG_THRESHOLD_PX
            || Math.abs(event.clientY - drag.startY) > DRAG_THRESHOLD_PX;
        let target = drag.target;
        if (drag.mode === 'move') {
            const start = Math.max(0, Math.min(GRID_MINUTES - drag.origin.duration, minutes - drag.grab));
            target = { day, minutes: start, duration: drag.origin.duration };
        } else {
            const originStart = minutesIntoGrid(new Date(drag.origin.at));
            const end = Math.max(originStart + MIN_PLAN_DURATION, minutes + PLAN_SLOT_MINUTES);
            target = { ...drag.target, duration: Math.min(end, GRID_MINUTES) - originStart };
        }
        if (moved !== drag.moved || target.day !== drag.target.day || target.minutes !== drag.target.minutes
            || target.duration !== drag.target.duration) {
            setDrag({ ...drag, moved, target });
        }
    };

    const place = (day: number, event: MouseEvent<HTMLElement>) => {
        if (suppressClick.current) { suppressClick.current = false; return; }
        setSelectedBlockId(null);
        if (!selectedStatId) return;
        const minutes = Math.min(slotMinutes(event), GRID_MINUTES - duration);
        const start = startOf(day, minutes);
        if (start <= now) return;
        const at = planKey(start);
        if (draft.some(item => item.statId === selectedStatId && item.at === at)) return;
        const id = newId();
        commit(current => [...current, { id, statId: selectedStatId, at, duration }]);
    };

    const beginDrag = (item: DraftStat, mode: Drag['mode'], event: ReactPointerEvent<HTMLElement>) => {
        if (event.button !== 0) return;
        event.stopPropagation();
        event.preventDefault();
        suppressClick.current = true;
        const column = (event.currentTarget as HTMLElement).closest('[data-plan-column]');
        const blockStart = minutesIntoGrid(new Date(item.at));
        const grab = column
            ? Math.max(0, slotMinutes({ clientY: event.clientY, currentTarget: column }) - blockStart)
            : 0;
        const day = days.findIndex(candidate => isSameDay(candidate, new Date(item.at)));
        setHover(null);
        setDrag({
            id: item.id, mode, origin: item, startX: event.clientX, startY: event.clientY, grab, moved: false,
            target: { day, minutes: blockStart, duration: item.duration },
        });
    };

    const blocksFor = (day: Date): PlannerBlock[] => [
        ...busy.filter(block => isSameDay(block.start, day)).map(block => ({ ...block, kind: 'busy' as const })),
        ...draft.filter(item => isSameDay(new Date(item.at), day)).map(item => ({
            ...plannedBlock(item, titleOf(item.statId)), id: item.id, kind: 'planned' as const, item,
        })),
        ...fixed.filter(item => isSameDay(new Date(item.at), day)).map(item => ({
            ...plannedBlock(item, titleOf(item.statId)), id: `f-${item.statId}-${item.at}`, kind: 'fixed' as const, item,
        })),
    ];

    const line = alpha(theme.palette.text.primary, theme.palette.mode === 'dark' ? 0.09 : 0.08);
    const halfLine = alpha(theme.palette.text.primary, theme.palette.mode === 'dark' ? 0.04 : 0.035);
    const busyFill = alpha(theme.palette.text.primary, theme.palette.mode === 'dark' ? 0.1 : 0.07);
    const pastStripe = alpha(theme.palette.text.primary, theme.palette.mode === 'dark' ? 0.06 : 0.05);
    const warning = theme.palette.warning.main;
    const nowColor = theme.palette.error.main;

    const ghost = (() => {
        if (drag?.moved) {
            const start = startOf(drag.target.day, drag.target.minutes);
            const clash = overlapping(start, addMinutes(start, drag.target.duration), takenBlocks(drag.id));
            return { ...drag.target, statId: drag.origin.statId, past: start <= now, clash, start };
        }
        if (drag || !hover || !selectedStatId) return null;
        const minutes = Math.min(hover.minutes, GRID_MINUTES - duration);
        const start = startOf(hover.day, minutes);
        if (startOf(hover.day, hover.minutes) <= now) {
            return { day: hover.day, minutes: hover.minutes, duration: PLAN_SLOT_MINUTES, statId: selectedStatId, past: true, clash: [], start };
        }
        const clash = overlapping(start, addMinutes(start, duration), takenBlocks());
        return { day: hover.day, minutes, duration, statId: selectedStatId, past: false, clash, start };
    })();

    return (
        <Box
            sx={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}
            data-testid="week-planner"
        >
            <Stack direction="row" alignItems="center" columnGap={1} rowGap={1} sx={{ px: 0.5, pb: 1, flexWrap: 'wrap' }}>
                <Stack direction="row" alignItems="center" sx={{ mr: 1 }}>
                    {onChangeWeek && (
                        <Tooltip title={canGoBack ? 'Previous week' : 'Past weeks can’t be planned'}>
                            <span>
                                <IconButton size="small" aria-label="Previous week" disabled={!canGoBack} onClick={() => changeWeek(-1)}>
                                    <ChevronLeftRoundedIcon />
                                </IconButton>
                            </span>
                        </Tooltip>
                    )}
                    <Typography variant="subtitle1" fontWeight={700} sx={{ px: 0.5, whiteSpace: 'nowrap' }}>{weekLabel}</Typography>
                    {onChangeWeek && (
                        <Tooltip title="Next week">
                            <IconButton size="small" aria-label="Next week" onClick={() => changeWeek(1)}>
                                <ChevronRightRoundedIcon />
                            </IconButton>
                        </Tooltip>
                    )}
                </Stack>
                {stats.length > 0 ? (
                    <>
                        <Autocomplete
                            size="small"
                            disableClearable
                            autoHighlight
                            options={statOptions}
                            value={selectedStatId ? statById.get(selectedStatId) ?? undefined : undefined}
                            onChange={(_, stat) => stat && selectStat(stat.id)}
                            getOptionLabel={stat => stat.name}
                            isOptionEqualToValue={(option, value) => option.id === value.id}
                            sx={{ width: 210 }}
                            renderOption={(props, stat) => {
                                const { key, ...rest } = props as typeof props & { key: string };
                                const count = plannedCount.get(stat.id) ?? 0;
                                return (
                                    <li key={key} {...rest}>
                                        <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: statColor(stat.id), mr: 1, flexShrink: 0 }} />
                                        <Typography variant="body2" noWrap sx={{ flex: 1 }}>{stat.name}</Typography>
                                        {count > 0 && <Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>{count}×</Typography>}
                                    </li>
                                );
                            }}
                            renderInput={params => (
                                <TextField
                                    {...params}
                                    inputRef={pickerRef}
                                    placeholder="Search stats  /"
                                    inputProps={{ ...params.inputProps, 'aria-label': 'Stat to plan' }}
                                    InputProps={{
                                        ...params.InputProps,
                                        startAdornment: selectedStatId ? (
                                            <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: statColor(selectedStatId), ml: 0.5, flexShrink: 0 }} />
                                        ) : null,
                                    }}
                                />
                            )}
                        />
                        <Select
                            size="small"
                            value={duration}
                            onChange={event => setDuration(Number(event.target.value))}
                            inputProps={{ 'aria-label': 'Duration' }}
                            renderValue={value => (
                                <Stack direction="row" alignItems="center" spacing={0.5}>
                                    <ScheduleRoundedIcon sx={{ fontSize: 16, color: 'text.secondary' }} />
                                    <span>{formatDuration(Number(value))}</span>
                                </Stack>
                            )}
                            sx={{ minWidth: 92 }}
                        >
                            {DURATION_CHOICES.map(choice => <MenuItem key={choice} value={choice}>{formatDuration(choice)}</MenuItem>)}
                        </Select>
                        {recentChips.map(id => (
                            <Chip
                                key={id}
                                size="small"
                                variant="outlined"
                                label={titleOf(id)}
                                onClick={() => selectStat(id)}
                                icon={<Box component="span" sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: statColor(id), ml: '8px !important' }} />}
                                sx={{ maxWidth: 140 }}
                            />
                        ))}
                        <Tooltip title={`Adds ${selectedStatId ? titleOf(selectedStatId) : 'the stat'} once to each remaining day that doesn’t have it, in the first free evening slot`}>
                            <span>
                                <Button
                                    size="small"
                                    disabled={!selectedStatId}
                                    onClick={() => commit(current => fillFreeTime(selectedStatId!, duration, current, fixed, busy, weekStart, now, newId))}
                                >
                                    Fill week
                                </Button>
                            </span>
                        </Tooltip>
                    </>
                ) : (
                    <Typography variant="body2" color="text.secondary">Create a yes/no stat on the Stats page to plan it here.</Typography>
                )}
                <Box sx={{ flex: 1 }} />
                {changes > 0 && (
                    <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>
                        {changes} unsaved change{changes === 1 ? '' : 's'}
                    </Typography>
                )}
                <Tooltip title="Undo (Ctrl+Z)">
                    <span><IconButton size="small" aria-label="Undo" disabled={!canUndo} onClick={undo}><UndoRoundedIcon fontSize="small" /></IconButton></span>
                </Tooltip>
                <Tooltip title="Redo (Ctrl+Shift+Z)">
                    <span><IconButton size="small" aria-label="Redo" disabled={!canRedo} onClick={redo}><RedoRoundedIcon fontSize="small" /></IconButton></span>
                </Tooltip>
                <Button
                    size="small"
                    variant="contained"
                    onClick={() => void save()}
                    disabled={changes === 0 || saving}
                    startIcon={saving ? <CircularProgress size={14} color="inherit" /> : undefined}
                >
                    Save plan
                </Button>
                <Tooltip title="Back to the calendar">
                    <IconButton size="small" aria-label="Back to the calendar" onClick={requestClose}><CloseRoundedIcon /></IconButton>
                </Tooltip>
            </Stack>
            {error && <Alert severity="error" onClose={() => setError(null)} sx={{ mx: 0.5, mb: 1, py: 0 }}>{error}</Alert>}
            <Box sx={{ display: 'grid', gridTemplateColumns: `${GUTTER}px repeat(7, minmax(0, 1fr))`, pb: 0.5 }}>
                <Box />
                {days.map(day => {
                    const today = isSameDay(day, now);
                    const over = addDays(day, 1) <= now;
                    return (
                        <Typography
                            key={day.toISOString()}
                            variant="caption"
                            textAlign="center"
                            fontWeight={today ? 800 : 600}
                            color={today ? 'primary' : 'text.secondary'}
                            sx={{ opacity: over ? 0.45 : 1 }}
                        >
                            {format(day, 'EEE d')}
                        </Typography>
                    );
                })}
                {allDay.length > 0 && (
                    <>
                        <Box />
                        {days.map((day, index) => (
                            <Stack key={day.toISOString()} spacing={0.25} sx={{ px: 0.25, pt: 0.5, minWidth: 0 }}>
                                {allDay.filter(event => event.days.includes(index)).map(event => (
                                    <Box
                                        key={event.id}
                                        title={`${event.title} · all day`}
                                        sx={{ fontSize: 10, lineHeight: 1.6, px: 0.5, borderRadius: 0.5, bgcolor: busyFill, color: 'text.secondary', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}
                                    >
                                        {event.title}
                                    </Box>
                                ))}
                            </Stack>
                        ))}
                    </>
                )}
            </Box>
            <Box ref={scrollRef} sx={{ flex: 1, minHeight: 0, overflowY: 'auto', userSelect: 'none' }}>
                <Box sx={{ display: 'grid', gridTemplateColumns: `${GUTTER}px repeat(7, minmax(0, 1fr))`, height: GRID_HEIGHT, position: 'relative' }}>
                    <Box sx={{ position: 'relative' }}>
                        {Array.from({ length: PLAN_DAY_END_HOUR - PLAN_DAY_START_HOUR }, (_, index) => (
                            <Typography key={index} variant="caption" color="text.secondary" sx={{ position: 'absolute', top: index * HOUR_HEIGHT - 7, right: 6, fontSize: 10 }}>
                                {index === 0 ? '' : format(new Date(2000, 0, 1, PLAN_DAY_START_HOUR + index), 'h a')}
                            </Typography>
                        ))}
                    </Box>
                    {days.map((day, dayIndex) => {
                        const isToday = isSameDay(day, now);
                        const pastHeight = isToday
                            ? Math.max(0, Math.min(GRID_HEIGHT, minutesIntoGrid(now) / 60 * HOUR_HEIGHT))
                            : addDays(day, 1) <= now ? GRID_HEIGHT : 0;
                        const hoveringPast = ghost && ghost.day === dayIndex && ghost.past && !drag;
                        return (
                            <Box
                                key={day.toISOString()}
                                data-testid={`plan-day-${format(day, 'yyyy-MM-dd')}`}
                                data-plan-column
                                onPointerMove={event => onColumnMove(dayIndex, event)}
                                onPointerLeave={() => setHover(null)}
                                onClick={event => place(dayIndex, event)}
                                sx={{
                                    position: 'relative',
                                    borderLeft: `1px solid ${line}`,
                                    cursor: drag ? (drag.mode === 'resize' ? 'ns-resize' : 'grabbing')
                                        : hoveringPast || !selectedStatId ? 'not-allowed' : 'pointer',
                                    backgroundImage: `repeating-linear-gradient(to bottom, ${line} 0, ${line} 1px, transparent 1px, transparent ${HOUR_HEIGHT / 2}px, ${halfLine} ${HOUR_HEIGHT / 2}px, ${halfLine} ${HOUR_HEIGHT / 2 + 1}px, transparent ${HOUR_HEIGHT / 2 + 1}px, transparent ${HOUR_HEIGHT}px)`,
                                }}
                            >
                                {pastHeight > 0 && (
                                    <Box
                                        data-testid={`plan-past-${format(day, 'yyyy-MM-dd')}`}
                                        sx={{
                                            position: 'absolute', inset: 0, height: pastHeight, pointerEvents: 'none',
                                            backgroundImage: `repeating-linear-gradient(135deg, ${pastStripe} 0, ${pastStripe} 2px, transparent 2px, transparent 8px)`,
                                        }}
                                    />
                                )}
                                {isToday && pastHeight > 0 && pastHeight < GRID_HEIGHT && (
                                    <Box sx={{ position: 'absolute', left: 0, right: 0, top: pastHeight - 1, height: 2, bgcolor: nowColor, zIndex: 3, pointerEvents: 'none',
                                        '&::before': { content: '""', position: 'absolute', left: -4, top: -3, width: 8, height: 8, borderRadius: '50%', bgcolor: nowColor } }} />
                                )}
                                {layoutLanes(blocksFor(day)).map(({ block, lane, lanes }) => (
                                    <PlanBlock
                                        key={block.id}
                                        block={block}
                                        lane={lane}
                                        lanes={lanes}
                                        busyFill={busyFill}
                                        dragging={drag?.moved === true && block.kind === 'planned' && block.item.id === drag.id}
                                        selected={block.kind === 'planned' && block.item.id === selectedBlockId}
                                        clash={block.kind === 'planned' ? overlapping(block.start, block.end, busy) : []}
                                        warning={warning}
                                        onBeginDrag={beginDrag}
                                        onRemove={removeItem}
                                    />
                                ))}
                                {ghost && ghost.day === dayIndex && (
                                    <Box
                                        data-testid="plan-preview"
                                        sx={{
                                            position: 'absolute',
                                            top: ghost.minutes / 60 * HOUR_HEIGHT,
                                            height: Math.max(PLAN_SLOT_HEIGHT * 2, ghost.duration / 60 * HOUR_HEIGHT) - 2,
                                            left: 2, right: 2, zIndex: 4, borderRadius: 1, px: 0.75, py: 0.25,
                                            pointerEvents: 'none', overflow: 'hidden', fontSize: 11, lineHeight: 1.3,
                                            ...(ghost.past ? {
                                                border: `1px dashed ${alpha(theme.palette.text.primary, 0.3)}`,
                                                bgcolor: alpha(theme.palette.text.primary, 0.06),
                                                color: 'text.secondary',
                                            } : {
                                                border: `1.5px dashed ${ghost.clash.length ? warning : statColor(ghost.statId)}`,
                                                bgcolor: alpha(ghost.clash.length ? warning : statColor(ghost.statId), 0.14),
                                                color: 'text.primary',
                                                fontWeight: 600,
                                            }),
                                        }}
                                    >
                                        {ghost.past ? (
                                            <Stack direction="row" alignItems="center" spacing={0.5}>
                                                <LockOutlinedIcon sx={{ fontSize: 12 }} /><span>In the past</span>
                                            </Stack>
                                        ) : (
                                            <>
                                                {titleOf(ghost.statId)}
                                                <Box component="span" sx={{ display: 'block', fontWeight: 400, color: 'text.secondary' }}>
                                                    {timeRange(ghost.start, ghost.duration)}
                                                </Box>
                                                {ghost.clash.length > 0 && (
                                                    <Box component="span" sx={{ display: 'block', fontWeight: 500, color: warning }}>
                                                        Overlaps {ghost.clash[0]}{ghost.clash.length > 1 ? ` +${ghost.clash.length - 1}` : ''}
                                                    </Box>
                                                )}
                                            </>
                                        )}
                                    </Box>
                                )}
                            </Box>
                        );
                    })}
                </Box>
            </Box>
            <Dialog open={Boolean(confirm)} onClose={() => setConfirm(null)} maxWidth="xs">
                <DialogContent>
                    <DialogContentText>{confirm?.message}</DialogContentText>
                </DialogContent>
                <DialogActions>
                    <Button onClick={() => setConfirm(null)}>Keep editing</Button>
                    <Button
                        color="error"
                        onClick={() => {
                            const action = confirm?.action;
                            setConfirm(null);
                            action?.();
                        }}
                    >
                        Discard
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
}

function isSameDayMonth(weekStart: Date): boolean {
    return weekStart.getMonth() === addDays(weekStart, 6).getMonth();
}

interface PlanBlockProps {
    block: PlannerBlock;
    lane: number;
    lanes: number;
    busyFill: string;
    dragging: boolean;
    selected: boolean;
    clash: string[];
    warning: string;
    onBeginDrag: (item: DraftStat, mode: 'move' | 'resize', event: ReactPointerEvent<HTMLElement>) => void;
    onRemove: (id: string) => void;
}

function PlanBlock({ block, lane, lanes, busyFill, dragging, selected, clash, warning, onBeginDrag, onRemove }: PlanBlockProps) {
    const minutes = (block.end.getTime() - block.start.getTime()) / 60_000;
    const top = Math.max(0, minutesIntoGrid(block.start)) / 60 * HOUR_HEIGHT;
    const rawHeight = Math.max(PLAN_SLOT_HEIGHT * 2 - 2, minutes / 60 * HOUR_HEIGHT - 2);
    const height = Math.min(rawHeight, GRID_HEIGHT - top);
    const showTime = height >= 30;
    const position = {
        position: 'absolute' as const,
        top,
        height,
        left: `calc(${(lane / lanes) * 100}% + 2px)`,
        width: `calc(${100 / lanes}% - 4px)`,
        borderRadius: 1,
        px: 0.75,
        py: 0.25,
        overflow: 'hidden',
        fontSize: 11,
        lineHeight: 1.3,
    };
    const range = `${format(block.start, 'EEE')} ${timeRange(block.start, minutes)}`;

    if (block.kind === 'busy') {
        return (
            <Box title={`${block.title} · ${range}`} sx={{ ...position, bgcolor: busyFill, color: 'text.secondary', zIndex: 1 }}>
                <Box sx={{ whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>{block.title}</Box>
            </Box>
        );
    }

    const color = statColor(block.item.statId);
    if (block.kind === 'fixed') {
        const Icon = block.item.reason === 'done' ? CheckRoundedIcon : block.item.reason === 'repeat' ? RepeatRoundedIcon : LockOutlinedIcon;
        return (
            <Box
                data-plan-block
                title={`${block.title} · ${range} · ${FIXED_HINT[block.item.reason]}`}
                onClick={event => event.stopPropagation()}
                sx={{ ...position, zIndex: 2, cursor: 'default', bgcolor: alpha(color, 0.1), borderLeft: `3px solid ${alpha(color, 0.5)}`, color: 'text.secondary' }}
            >
                <Stack direction="row" alignItems="center" spacing={0.5} sx={{ minWidth: 0 }}>
                    <Icon sx={{ fontSize: 12, flexShrink: 0 }} />
                    <Box sx={{ whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>{block.title}</Box>
                </Stack>
            </Box>
        );
    }

    const { item } = block;
    const label = `${block.title} at ${format(block.start, 'EEE h:mm a')}`;
    return (
        <Box
            role="button"
            data-plan-block
            tabIndex={0}
            aria-label={label}
            aria-pressed={selected}
            title={`${block.title} · ${range}${clash.length ? ` · overlaps ${clash.join(', ')}` : ''}\nDrag to move · drag the bottom edge to change length`}
            onPointerDown={event => onBeginDrag(item, 'move', event)}
            onClick={event => event.stopPropagation()}
            onKeyDown={event => {
                if (event.key === 'Delete' || event.key === 'Backspace') {
                    event.preventDefault();
                    event.stopPropagation();
                    onRemove(item.id);
                }
            }}
            sx={{
                ...position,
                zIndex: 2,
                cursor: 'grab',
                touchAction: 'none',
                bgcolor: alpha(color, 0.22),
                borderLeft: `3px solid ${color}`,
                color: 'text.primary',
                fontWeight: 600,
                opacity: dragging ? 0.35 : 1,
                outline: selected ? `2px solid ${color}` : 'none',
                outlineOffset: 1,
                '&:hover': { bgcolor: alpha(color, 0.32) },
                '&:hover .plan-remove, &:focus-visible .plan-remove': { opacity: 1 },
                '&:focus-visible': { outline: `2px solid ${color}` },
            }}
        >
            <Stack direction="row" alignItems="center" spacing={0.5} sx={{ minWidth: 0, pr: 1.5 }}>
                {clash.length > 0 && <Box component="span" title={`Overlaps ${clash.join(', ')}`} sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: warning, flexShrink: 0 }} />}
                <Box sx={{ whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>{block.title}</Box>
            </Stack>
            {showTime && (
                <Box component="span" sx={{ display: 'block', fontWeight: 400, color: 'text.secondary' }}>
                    {timeRange(block.start, minutes)}
                </Box>
            )}
            <IconButton
                className="plan-remove"
                size="small"
                aria-label={`Remove ${label}`}
                onPointerDown={event => event.stopPropagation()}
                onClick={event => { event.stopPropagation(); onRemove(item.id); }}
                sx={{ position: 'absolute', top: 1, right: 1, p: 0.125, opacity: selected ? 1 : 0, transition: 'opacity 120ms', bgcolor: 'background.paper', '&:hover': { bgcolor: 'background.paper' } }}
            >
                <CloseRoundedIcon sx={{ fontSize: 12 }} />
            </IconButton>
            <Box
                data-testid={`resize-${item.id}`}
                onPointerDown={event => onBeginDrag(item, 'resize', event)}
                sx={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 6, cursor: 'ns-resize' }}
            />
        </Box>
    );
}
