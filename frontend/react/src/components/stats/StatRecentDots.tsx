import React, { useRef, useState, useEffect } from 'react';
import {
    alpha, Box, Stack, Tooltip, Typography, CircularProgress, Popover,
    ToggleButton, ToggleButtonGroup, Slider, Button,
    Alert,
} from '@mui/material';
import { useTheme, Theme } from '@mui/material/styles';
import CheckIcon from '@mui/icons-material/Check';
import CloseIcon from '@mui/icons-material/Close';
import RemoveCircleOutlineIcon from '@mui/icons-material/RemoveCircleOutline';
import { format, subDays } from 'date-fns';
import { StatDefinition, StatEntry, StatEntryStatus, StatType } from '../../types/Stats';
import { getLastMonthWindow, statService } from '../../services/api/statService';
import { KeyboardEvent } from 'react';
import {
    effectiveStatMorality,
    getBooleanChoiceColor,
    getBooleanChoiceTextColor,
    getStatFeedback,
    getStatFeedbackColor,
    showStatFeedback,
} from '../../services/statFeedback';
import {
    formatDurationValue,
    formatTimeValue,
    minutesToTimeValue,
    timeValueToMinutes,
    timeValueToScale,
} from '../../services/utils/statValues';
import { DurationInput } from './DurationInput';
import { readStatInputPreference, saveStatInputPreference } from '../../services/utils/inputPreferences';
import { statNumericValueLabel, statValueColor, statValueLabel } from './statVisualization';
import { AppTimeField } from '../input/AppPickerFields';
import { AppNumberField } from '../input/AppNumberField';
import { StatInputField } from './StatInputField';
import { statInputLabel } from './statInputLabels';
import { SubStatInputFields, SubStatInputFieldsHandle } from './SubStatInputFields';
import { StatEntryHeader, StatInputSection } from './StatEntryInputLayout';
import { canEarnGold, GOLD_FEEDBACK_COLOR, GOLD_MARK_COLOR, goldStatCircleSx, isGoldStatAnswer } from './goldStatCircle';

const CIRCLE_SIZE = 24;
const THRESHOLD_COLOR_TRANSITION = 0.75;
const SLEEP_GREEN_BAND_MINUTES = 60;
const SLEEP_BAD_COLOR_RANGE_MINUTES = 3 * 60;

function isSleepStat(def: StatDefinition): boolean {
    return def.systemKey === 'sleep_hours'
        || def.systemKey === 'sleep_time'
        || def.systemKey === 'wake_up_time';
}

function sleepGoodDirectionImprovement(def: StatDefinition, value: number): number {
    return def.type === 'TIME'
        ? (effectiveStatMorality(def) === 'BAD' ? -1 : 1)
            * (timeValueToScale(def, def.goodThreshold!) - timeValueToScale(def, value))
        : value - def.goodThreshold!;
}

function sleepColorHue(def: StatDefinition, value: number): number {
    const improvement = sleepGoodDirectionImprovement(def, value);
    if (improvement >= -SLEEP_GREEN_BAND_MINUTES) {
        const greenProgress = Math.min(
            1,
            (improvement + SLEEP_GREEN_BAND_MINUTES) / (2 * SLEEP_GREEN_BAND_MINUTES),
        );
        return 90 + greenProgress * 30;
    }

    const redProgress = Math.min(
        1,
        (-improvement - SLEEP_GREEN_BAND_MINUTES) / SLEEP_BAD_COLOR_RANGE_MINUTES,
    );
    return 90 * (1 - redProgress);
}

function getThresholdGoodnessRatio(
    value: number,
    threshold: number,
    morality: 'GOOD' | 'BAD',
): number {
    if (threshold > 0) {
        if (morality === 'GOOD') return value / threshold;
        return value <= 0 ? 3 : threshold / value;
    }

    const improvement = morality === 'GOOD'
        ? value - threshold
        : threshold - value;
    return 1 + improvement / Math.max(Math.abs(threshold), 1);
}

function getTimeThresholdGoodnessRatio(
    def: StatDefinition,
    value: number,
    threshold: number,
    morality: 'GOOD' | 'BAD',
): number {
    const scaledThreshold = timeValueToScale(def, threshold);
    const scaledValue = timeValueToScale(def, value);
    if (morality === 'BAD') return scaledThreshold === 0 ? 2 : scaledValue / scaledThreshold;
    return scaledThreshold === 0
        ? scaledValue === 0 ? 2 : 0
        : scaledThreshold / Math.max(scaledValue, 1);
}

function thresholdGoodnessRatio(def: StatDefinition, value: number): number | null {
    if ((def.type !== 'NUMBER' && def.type !== 'RANGE' && def.type !== 'TIME' && def.type !== 'DURATION')
        || def.goodThreshold == null
        || !Number.isFinite(def.goodThreshold)) {
        return null;
    }

    const morality = effectiveStatMorality(def);
    if (morality !== 'GOOD' && morality !== 'BAD') return null;

    return def.type === 'TIME'
        ? getTimeThresholdGoodnessRatio(def, value, def.goodThreshold, morality)
        : getThresholdGoodnessRatio(value, def.goodThreshold, morality);
}

/**
 * Where a judged value sits between its target and far off it: progress 0 is at the target,
 * 1 is well past it, either way (good is true when past it on the good side).
 */
function thresholdPlacement(def: StatDefinition, value: number): { good: boolean; progress: number } | null {
    if (isSleepStat(def) && def.goodThreshold != null) {
        const position = sleepColorHue(def, value) / 120;
        return { good: position >= 0.5, progress: Math.min(1, Math.abs(position - 0.5) * 2) };
    }
    const goodnessRatio = thresholdGoodnessRatio(def, value);
    if (goodnessRatio == null) return null;
    return {
        good: goodnessRatio >= 1,
        progress: Math.min(1, Math.abs(goodnessRatio - 1) / THRESHOLD_COLOR_TRANSITION),
    };
}

// The yellow of "right at the target" is light, so values near it get dark text.
const DARK_TEXT_PROGRESS = 0.72;

function getThresholdCircleBg(def: StatDefinition, value: number, theme: Theme): string | null {
    const placement = thresholdPlacement(def, value);
    if (!placement) return null;
    const directionColor = placement.good ? theme.palette.success.dark : theme.palette.error.dark;
    const thresholdColor = `color-mix(in srgb, ${theme.palette.info.medium ?? theme.palette.warning.main} 78%, ${theme.palette.common.black} 22%)`;
    return `color-mix(in srgb, ${directionColor} ${placement.progress * 100}%, ${thresholdColor} ${(1 - placement.progress) * 100}%)`;
}

function getCircleTextColor(def: StatDefinition, value: number, theme: Theme): string {
    const placement = thresholdPlacement(def, value);
    if (placement && placement.progress < DARK_TEXT_PROGRESS) return theme.palette.grey[900];
    return def.type === 'TIME' || def.type === 'DURATION'
        ? theme.palette.common.white
        : theme.palette.text.primary;
}

function getCircleBg(
    def: StatDefinition,
    value: number | undefined,
    theme: Theme,
    status: StatEntryStatus = 'RECORDED',
): string {
    if (value === undefined) return theme.palette.action.disabledBackground;
    if (def.type === 'BOOLEAN') {
        return theme.palette[getBooleanChoiceColor(def, value === 1 ? 1 : 0, status)].main;
    }

    const thresholdCircleBg = getThresholdCircleBg(def, value, theme);
    if (thresholdCircleBg) return thresholdCircleBg;

    const feedback = getStatFeedback(def, value);
    if (feedback === 'CELEBRATE') return theme.palette.success.main;
    if (feedback === 'SAD') return theme.palette.error.main;

    if (effectiveStatMorality(def) === 'NEUTRAL') {
        switch (def.type) {
            case 'RANGE': {
                const t = Math.max(0, Math.min(1, (value - def.minValue!) / (def.maxValue! - def.minValue!)));
                return `color-mix(in srgb, ${theme.palette.secondary.main} ${(1 - t) * 100}%, ${theme.palette.primary.main} ${t * 100}%)`;
            }
            default:
                break;
        }
    }

    switch (def.type) {
        case 'RANGE': {
            const t = Math.max(0, Math.min(1, (value - def.minValue!) / (def.maxValue! - def.minValue!)));
            return `hsl(${Math.round(t * 120)}, 65%, 42%)`;
        }
        case 'TIME':
        case 'DURATION':
            return statValueColor(def, value, theme);
        case 'NUMBER':
        default:
            return theme.palette.mode === 'dark'
                ? 'rgba(255,255,255,0.08)'
                : 'rgba(0,0,0,0.07)';
    }
}

function formatCircleValue(value: number): string {
    if (Math.abs(value) >= 10000) return `${Math.round(value / 1000)}k`;
    if (Math.abs(value) >= 1000) return `${(value / 1000).toFixed(1)}k`;
    if (Number.isInteger(value)) return String(value);
    return value.toFixed(1);
}

function formatDurationCircleValue(value: number): string {
    const rounded = Math.max(0, Math.round(value));
    const hours = Math.floor(rounded / 60);
    const minutes = rounded % 60;
    if (hours === 0) return `${minutes}m`;
    if (minutes === 0) return `${hours}h`;
    return `${(rounded / 60).toFixed(1)}h`;
}

function formatSleepDurationCircleValue(value: number): string {
    return `${(Math.max(0, value) / 60).toFixed(1)}h`;
}

interface PopoverState {
    anchorEl: HTMLElement;
    date: string;
}

interface Props {
    definition: StatDefinition;
    subStatDefinitions?: StatDefinition[];
    refreshKey: number;
    onEntryChanged?: (definitionId: string) => void;
    onError?: (message: string) => void;
}

function recentValueMap(entries: StatEntry[] | undefined, recentStart: string, to: string) {
    return new Map(
        (entries ?? [])
            .filter(entry => entry.date >= recentStart && entry.date <= to)
            .map(entry => [entry.date, entry.value]),
    );
}

function recentStatusMap(entries: StatEntry[] | undefined, recentStart: string, to: string): Map<string, StatEntryStatus> {
    return new Map<string, StatEntryStatus>(
        (entries ?? [])
            .filter(entry => entry.date >= recentStart && entry.date <= to)
            .map(entry => [entry.date, entry.status ?? 'RECORDED'] as [string, StatEntryStatus]),
    );
}

function recentEntryMap(entries: StatEntry[] | undefined, recentStart: string, to: string): Map<string, StatEntry> {
    return new Map(
        (entries ?? [])
            .filter(entry => entry.date >= recentStart && entry.date <= to)
            .map(entry => [entry.date, entry]),
    );
}

export const StatRecentDots = React.memo(function StatRecentDots({
    definition,
    subStatDefinitions = [],
    refreshKey,
    onEntryChanged,
    onError,
}: Props) {
    const theme = useTheme();
    const { from, to } = getLastMonthWindow();
    const recentStart = format(subDays(new Date(), 4), 'yyyy-MM-dd');
    const last5Days = Array.from({ length: 5 }, (_, i) =>
        format(subDays(new Date(), 4 - i), 'yyyy-MM-dd')
    );
    const cachedEntries = statService.getCachedEntries(definition.id, from, to);
    const [valueMap, setValueMap] = useState<Map<string, number>>(() => recentValueMap(cachedEntries, recentStart, to));
    const [statusMap, setStatusMap] = useState<Map<string, StatEntryStatus>>(() => recentStatusMap(cachedEntries, recentStart, to));
    const [entryMap, setEntryMap] = useState<Map<string, StatEntry>>(() => recentEntryMap(cachedEntries, recentStart, to));
    const [loading, setLoading] = useState(() => !cachedEntries);
    const goldPossible = canEarnGold(definition);
    // Until the scheduled days are known no circle turns gold, so a planned yes never flashes gold first.
    const [scheduledDates, setScheduledDates] = useState<ReadonlySet<string> | null>(() => {
        const cached = statService.getCachedScheduledDates(definition.id, recentStart, to);
        return cached ? new Set(cached) : null;
    });
    const isScheduled = (date: string) => scheduledDates === null || scheduledDates.has(date);

    // Popover state
    const [popover, setPopover] = useState<PopoverState | null>(null);
    const [editValue, setEditValue] = useState<number | null>(null);
    const [editAdditionalValues, setEditAdditionalValues] = useState<Partial<Record<StatType, number>>>({});
    const [editStatus, setEditStatus] = useState<StatEntryStatus>('RECORDED');
    const [saveError, setSaveError] = useState<string | null>(null);
    const [valueMissing, setValueMissing] = useState(false);
    const [subStatsReady, setSubStatsReady] = useState(subStatDefinitions.length === 0);
    const [saving, setSaving] = useState(false);
    const popoverContentRef = useRef<HTMLDivElement | null>(null);
    const saveButtonRef = useRef<HTMLButtonElement | null>(null);
    const subStatInputsRef = useRef<SubStatInputFieldsHandle | null>(null);
    const entryMutationVersionsRef = useRef(new Map<string, number>());
    const forceRefreshOnMountRef = useRef(true);

    useEffect(() => {
        let cancelled = false;
        const cached = statService.getCachedEntries(definition.id, from, to);
        if (cached) {
            setValueMap(recentValueMap(cached, recentStart, to));
            setStatusMap(recentStatusMap(cached, recentStart, to));
            setEntryMap(recentEntryMap(cached, recentStart, to));
            setLoading(false);
        }

        const forceRefresh = forceRefreshOnMountRef.current;
        forceRefreshOnMountRef.current = false;
        statService.getEntries(definition.id, from, to, forceRefresh)
            .then(entries => {
                if (!cancelled) {
                    setValueMap(recentValueMap(entries, recentStart, to));
                    setStatusMap(recentStatusMap(entries, recentStart, to));
                    setEntryMap(recentEntryMap(entries, recentStart, to));
                }
            })
            .catch(e => console.error('Failed to load recent dots:', e))
            .finally(() => {
                if (!cancelled) setLoading(false);
            });

        return () => { cancelled = true; };
    }, [definition.id, from, recentStart, refreshKey, to]);

    useEffect(() => {
        if (!goldPossible) return undefined;
        let cancelled = false;
        statService.getScheduledDates(definition.id, recentStart, to)
            .then(dates => { if (!cancelled) setScheduledDates(new Set(dates)); })
            .catch(e => console.error('Failed to load scheduled stat days:', e));
        return () => { cancelled = true; };
    }, [definition.id, goldPossible, recentStart, refreshKey, to]);

    const openPopover = (e: React.MouseEvent<HTMLElement>, date: string) => {
        e.stopPropagation(); // don't select the stat in the left panel
        const existing = valueMap.get(date);
        setEditStatus(statusMap.get(date) ?? 'RECORDED');
        setEditAdditionalValues(entryMap.get(date)?.additionalValues ?? {});
        setEditValue(existing ?? (
            definition.type === 'TIME' || definition.type === 'DURATION'
                ? readStatInputPreference(definition.id, definition.type)
                : null
        ));
        setSaveError(null);
        setValueMissing(false);
        setSubStatsReady(subStatDefinitions.length === 0);
        setPopover({ anchorEl: e.currentTarget, date });
    };

    const closePopover = () => {
        setPopover(null);
        setEditValue(null);
        setEditAdditionalValues({});
        setEditStatus('RECORDED');
        setSaveError(null);
        setValueMissing(false);
    };

    const saveMainEntry = () => {
        if (!popover) return;
        const activePopover = popover;
        const previousValue = valueMap.get(activePopover.date);
        const previousStatus = statusMap.get(activePopover.date);
        const previousEntry = entryMap.get(activePopover.date);
        const previousHadEntry = valueMap.has(activePopover.date);
        const nextAdditionalValues = editStatus === 'NOT_PLANNED'
            ? {}
            : Object.fromEntries(
                (definition.additionalInputTypes ?? [])
                    .filter(type => editAdditionalValues[type] != null)
                    .map(type => [type, editAdditionalValues[type]]),
            ) as Partial<Record<StatType, number>>;
        if (editValue == null && editStatus !== 'NOT_PLANNED'
            && Object.keys(nextAdditionalValues).length > 0) {
            setValueMissing(true);
            setSaveError(`Choose a value for ${definition.name} before saving its additional inputs.`);
            return;
        }
        // Saving an empty field on a day with nothing logged would do nothing; ask for the value.
        if (editValue == null && editStatus !== 'NOT_PLANNED' && !previousHadEntry) {
            setValueMissing(true);
            return;
        }
        // The editor unmounts before the request resolves, so preserve the source circle's position.
        const feedbackAnchor = activePopover.anchorEl.getBoundingClientRect();
        const mutationVersion = (entryMutationVersionsRef.current.get(activePopover.date) ?? 0) + 1;
        entryMutationVersionsRef.current.set(activePopover.date, mutationVersion);
        const nextValue = editStatus === 'NOT_PLANNED' ? 0 : editValue;

        // Reflect the edit before the request starts. The service also keeps this
        // value in its optimistic cache so the chart and summary update together.
        setValueMap(previous => {
            const next = new Map(previous);
            if (editValue === null && editStatus !== 'NOT_PLANNED') next.delete(activePopover.date);
            else next.set(activePopover.date, nextValue ?? 0);
            return next;
        });
        setStatusMap(previous => {
            const next = new Map(previous);
            if (editValue === null && editStatus !== 'NOT_PLANNED') next.delete(activePopover.date);
            else next.set(activePopover.date, editStatus);
            return next;
        });
        setEntryMap(previous => {
            const next = new Map(previous);
            if (editValue === null && editStatus !== 'NOT_PLANNED') {
                next.delete(activePopover.date);
            } else {
                next.set(activePopover.date, {
                    ...(previousEntry ?? {}),
                    id: previousEntry?.id ?? `optimistic-${definition.id}-${activePopover.date}`,
                    statDefinitionId: definition.id,
                    statDefinition: definition,
                    date: activePopover.date,
                    value: nextValue ?? 0,
                    status: editStatus,
                    additionalValues: nextAdditionalValues,
                    userId: previousEntry?.userId ?? '',
                });
            }
            return next;
        });
        closePopover();
        setSaveError(null);
        if (editValue !== null && editStatus !== 'NOT_PLANNED') {
            showStatFeedback(definition, editValue, feedbackAnchor, {
                positiveEffect: 'pulse',
                color: isGoldStatAnswer(definition, editValue, editStatus, isScheduled(activePopover.date))
                    ? GOLD_FEEDBACK_COLOR
                    : getStatFeedbackColor(definition, editValue, theme),
            });
        }
        const request = {
                statDefinitionId: definition.id,
                date: activePopover.date,
                value: editStatus === 'NOT_PLANNED' ? null : editValue,
                status: editStatus,
                additionalValues: nextAdditionalValues,
            };
        const savePromise = statService.recordEntry(request);
        onEntryChanged?.(definition.id);
        void savePromise
            .then(() => {
                if (entryMutationVersionsRef.current.get(activePopover.date) !== mutationVersion) return;
                if (editValue !== null && (definition.type === 'TIME' || definition.type === 'DURATION')) {
                    saveStatInputPreference(definition.id, definition.type, editValue);
                }
            })
            .catch(err => {
                console.error('Failed to save entry:', err);
                if (entryMutationVersionsRef.current.get(activePopover.date) === mutationVersion) {
                    setValueMap(previous => {
                        const next = new Map(previous);
                        if (previousHadEntry) next.set(activePopover.date, previousValue!);
                        else next.delete(activePopover.date);
                        return next;
                    });
                    setStatusMap(previous => {
                        const next = new Map(previous);
                        if (previousHadEntry) next.set(activePopover.date, previousStatus ?? 'RECORDED');
                        else next.delete(activePopover.date);
                        return next;
                    });
                    setEntryMap(previous => {
                        const next = new Map(previous);
                        if (previousEntry) next.set(activePopover.date, previousEntry);
                        else next.delete(activePopover.date);
                        return next;
                    });
                    onEntryChanged?.(definition.id);
                    setSaveError('Failed to save. Please try again.');
                }
                onError?.('Failed to save this statistic.');
            });
    };

    const handleSave = async () => {
        if (!popover || saving) return;
        if (!subStatsReady) {
            setSaveError('Related stat inputs are still loading. Please try again in a moment.');
            return;
        }
        setSaving(true);
        try {
            const subStatsSaved = await (subStatInputsRef.current?.save() ?? Promise.resolve(true));
            if (subStatsSaved) saveMainEntry();
        } finally {
            setSaving(false);
        }
    };

    const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key !== 'Enter') return;

        // Let multiline or composition-heavy inputs keep their default behavior.
        const target = event.target as HTMLElement;
        if (target.tagName === 'TEXTAREA') return;

        event.preventDefault();
        void handleSave();
    };

    if (loading) {
        return <CircularProgress size={14} sx={{ mx: 1 }} />;
    }

    return (
        <>
            <Stack direction="row" spacing={0.75} alignItems="center">
                {last5Days.map(date => {
                    const value = valueMap.get(date);
                    const hasEntry = value !== undefined;
                    const status = statusMap.get(date) ?? 'RECORDED';
                    const bg = getCircleBg(definition, value, theme, status);
                    const hasVisibleValue = definition.type === 'NUMBER'
                        || definition.type === 'TIME'
                        || definition.type === 'DURATION';
                    const label = hasEntry && hasVisibleValue
                            ? definition.type === 'NUMBER'
                            ? formatCircleValue(value!)
                            : definition.type === 'DURATION'
                                ? definition.systemKey === 'sleep_hours'
                                    ? formatSleepDurationCircleValue(value!)
                                    : formatDurationCircleValue(value!)
                                : statValueLabel(definition, value!)
                        : null;
                    const gold = isGoldStatAnswer(definition, value, status, isScheduled(date));
                    const markColor = gold ? GOLD_MARK_COLOR : alpha(theme.palette.common.white, 0.78);
                    const booleanIcon = hasEntry && definition.type === 'BOOLEAN'
                        ? status === 'NOT_PLANNED'
                            ? <RemoveCircleOutlineIcon sx={{ fontSize: 18, color: markColor }} />
                            : value === 1
                            ? <CheckIcon sx={{ fontSize: gold ? 15 : 18, color: markColor, fontWeight: 700, position: 'relative', zIndex: 1 }} />
                            : <CloseIcon sx={{ fontSize: gold ? 15 : 18, color: markColor, fontWeight: 700, position: 'relative', zIndex: 1 }} />
                        : null;
                    const tooltipText = hasEntry
                        ? definition.type === 'BOOLEAN'
                            ? status === 'NOT_PLANNED' ? 'Not planned' : value === 1 ? 'Yes' : 'No'
                            : definition.type === 'TIME'
                                ? formatTimeValue(value)
                                : definition.type === 'DURATION'
                                    ? formatDurationValue(value)
                                : statValueLabel(definition, value)
                        : 'No entry';
                    const additionalTooltip = (definition.additionalInputTypes ?? [])
                        .filter(type => entryMap.get(date)?.additionalValues?.[type] != null)
                        .map(type => {
                            const additionalValue = entryMap.get(date)?.additionalValues?.[type];
                            const label = type === 'NUMBER'
                                ? statNumericValueLabel(additionalValue!, definition.unit)
                                : String(additionalValue);
                            return `${statInputLabel(type)}: ${label}`;
                        })
                        .join(', ');

                    return (
                        <Tooltip
                            key={date}
                            title={`${format(new Date(date + 'T12:00:00'), 'MMM d')}: ${tooltipText}${additionalTooltip ? ` · ${additionalTooltip}` : ''} — click to edit`}
                            placement="top"
                        >
                            <Box
                                onClick={e => openPopover(e, date)}
                                sx={{
                                    width: CIRCLE_SIZE,
                                    height: CIRCLE_SIZE,
                                    borderRadius: '50%',
                                    bgcolor: bg,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    flexShrink: 0,
                                    cursor: 'pointer',
                                    border: definition.type === 'NUMBER' && !hasEntry
                                        ? `1px dashed ${theme.palette.divider}`
                                        : 'none',
                                    transition: 'filter 0.15s, transform 0.15s',
                                    '&:hover': {
                                        filter: 'brightness(1.2)',
                                        transform: 'scale(1.15)',
                                    },
                                    ...(gold ? goldStatCircleSx : {}),
                                }}
                            >
                                {booleanIcon}
                                {label && !booleanIcon && (
                                    <Typography
                                        sx={{
                                            fontSize: definition.type === 'DURATION'
                                                ? label.length > 5 ? 7 : 8
                                                : label.length > 5 ? 6 : label.length > 3 ? 7 : 9,
                                            fontWeight: 700,
                                            color: getCircleTextColor(definition, value!, theme),
                                            lineHeight: 1,
                                            userSelect: 'none',
                                        }}
                                    >
                                        {label}
                                    </Typography>
                                )}
                            </Box>
                        </Tooltip>
                    );
                })}
            </Stack>

            <Popover
                open={Boolean(popover)}
                anchorEl={popover?.anchorEl}
                onClose={closePopover}
                transitionDuration={0}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
                transformOrigin={{ vertical: 'top', horizontal: 'center' }}
                slotProps={{
                    paper: {
                        sx: {
                            p: 2,
                            minWidth: 'min(240px, calc(100vw - 32px))',
                            maxWidth: 'min(380px, calc(100vw - 32px))',
                            maxHeight: 'min(70vh, 560px)',
                            overflowY: 'auto',
                            boxShadow: theme.shadows[6],
                        },
                    },
                }}
            >
                {popover && (
                    <Box
                        ref={popoverContentRef}
                        sx={{ width: '100%' }}
                        onClick={event => {
                            if (!(event.target instanceof Node) || !saveButtonRef.current?.contains(event.target)) {
                                event.stopPropagation();
                            }
                        }}
                        onKeyDown={handleKeyDown}
                    >
                        <Stack spacing={1.5} alignItems="stretch" sx={{ width: '100%', textAlign: 'left' }}>
                        <StatEntryHeader
                            title={definition.name}
                            date={format(new Date(popover.date + 'T12:00:00'), 'EEEE, MMM d, yyyy')}
                        />

                        {definition.type === 'BOOLEAN' && (
                            <ToggleButtonGroup
                                value={editStatus === 'NOT_PLANNED'
                                    ? 'not-planned'
                                    : editValue === 1 ? 'yes' : editValue === 0 ? 'no' : null}
                                exclusive
                                onChange={(_, v) => {
                                    setEditStatus(v === 'not-planned' ? 'NOT_PLANNED' : 'RECORDED');
                                    setEditValue(v === null ? null : v === 'yes' ? 1 : 0);
                                }}
                                size="small"
                            >
                                <ToggleButton
                                    value="yes"
                                    sx={{ '&.Mui-selected': { bgcolor: `${getBooleanChoiceColor(definition, 1)}.main`, color: getBooleanChoiceTextColor(definition, 1), '&:hover': { bgcolor: `${getBooleanChoiceColor(definition, 1)}.dark` } } }}
                                >
                                    Yes
                                </ToggleButton>
                                <ToggleButton
                                    value="not-planned"
                                    sx={{ '&.Mui-selected': { bgcolor: 'notPlanned.main', color: 'notPlanned.contrastText', '&:hover': { bgcolor: 'notPlanned.dark' } } }}
                                >
                                    Not planned
                                </ToggleButton>
                                <ToggleButton
                                    value="no"
                                    sx={{ '&.Mui-selected': { bgcolor: `${getBooleanChoiceColor(definition, 0)}.main`, color: getBooleanChoiceTextColor(definition, 0), '&:hover': { bgcolor: `${getBooleanChoiceColor(definition, 0)}.dark` } } }}
                                >
                                    No
                                </ToggleButton>
                            </ToggleButtonGroup>
                        )}

                        {definition.type === 'NUMBER' && (
                            <AppNumberField
                                autoComplete="off"
                                size="small"
                                value={editValue ?? ''}
                                onChange={e => {
                                    setEditValue(e.target.value === '' ? null : Number(e.target.value));
                                    setValueMissing(false);
                                }}
                                onStepValueChange={value => {
                                    setEditValue(value);
                                    setValueMissing(false);
                                }}
                                error={valueMissing}
                                autoFocus
                                sx={{ width: 160 }}
                            />
                        )}

                        {definition.type === 'TIME' && (
                            <AppTimeField
                                size="small"
                                value={minutesToTimeValue(editValue)}
                                onChange={value => {
                                    setEditValue(value ? timeValueToMinutes(value) : null);
                                    setValueMissing(false);
                                }}
                                error={valueMissing}
                                autoFocus
                                minutesStep={1}
                                inputProps={{ 'aria-label': `${definition.name} time` }}
                                sx={{ width: '100%' }}
                            />
                        )}

                        {definition.type === 'DURATION' && (
                            <DurationInput
                                value={editValue}
                                onChange={value => {
                                    setEditValue(value);
                                    setValueMissing(false);
                                }}
                                ariaLabel={definition.name}
                                error={valueMissing}
                                autoFocus
                                onTabFromMinutes={event => {
                                    const saveButton = saveButtonRef.current;
                                    if (!saveButton || saveButton.disabled) return;
                                    event.preventDefault();
                                    saveButton.focus();
                                }}
                            />
                        )}

                        {definition.type === 'RANGE' && (
                            <Box sx={{ px: 1, width: 200 }}>
                                <Slider
                                    value={editValue ?? definition.minValue ?? 0}
                                    min={definition.minValue}
                                    max={definition.maxValue}
                                    step={1}
                                    marks
                                    valueLabelDisplay="auto"
                                    onChange={(event, v) => {
                                        setEditValue(v as number);
                                    }}
                                />
                                <Stack direction="row" justifyContent="space-between">
                                    <Typography variant="caption" color="text.secondary">{definition.minValue}</Typography>
                                    <Typography variant="caption" color="text.secondary">{definition.maxValue}</Typography>
                                </Stack>
                                <Button size="small" onClick={() => setEditValue(null)}>
                                    Clear
                                </Button>
                            </Box>
                        )}

                        {(definition.additionalInputTypes ?? []).map(type => (
                            <StatInputSection key={type} title={statInputLabel(type)}>
                                <StatInputField
                                    definition={definition}
                                    type={type}
                                    value={editAdditionalValues[type] ?? null}
                                    hideInputLabel
                                    onChange={value => setEditAdditionalValues(previous => {
                                        const next = { ...previous };
                                        if (value == null) delete next[type];
                                        else next[type] = value;
                                        return next;
                                    })}
                                    onFocus={() => undefined}
                                />
                            </StatInputSection>
                        ))}

                        {popover && (
                            <SubStatInputFields
                                ref={subStatInputsRef}
                                definitions={subStatDefinitions}
                                date={popover.date}
                                refreshKey={refreshKey}
                                onEntryChanged={onEntryChanged}
                                onError={onError}
                                onReadyChange={setSubStatsReady}
                                onEnter={() => { void handleSave(); }}
                            />
                        )}

                        {saveError && (
                            <Alert severity="error" sx={{ py: 0 }}>{saveError}</Alert>
                        )}
                        </Stack>

                        <Stack direction="row" spacing={1} justifyContent="space-between" sx={{ mt: 2 }}>
                            <Button
                                size="small"
                                onClick={event => {
                                    event.stopPropagation();
                                    closePopover();
                                }}
                            >
                                Cancel
                            </Button>
                            <Button
                                ref={saveButtonRef}
                                size="small"
                                variant="contained"
                                onClick={() => { void handleSave(); }}
                                disabled={saving || !subStatsReady}
                            >
                                {saving ? <CircularProgress size={16} color="inherit" /> : 'Save'}
                            </Button>
                        </Stack>
                    </Box>
                )}
            </Popover>
        </>
    );
});
