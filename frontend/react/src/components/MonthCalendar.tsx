import { AlarmSettings } from './alarms/AlarmSettings';
import { CompactPopover } from './CompactPopover';
import {
    Alert, Box, Button, Checkbox, Chip, Collapse, DialogActions, DialogContent,
    DialogContentText, DialogTitle, Divider, FormControlLabel, FormGroup, List, ListItem,
    ListItemButton, ListItemText, Popover, Snackbar, IconButton, Fade, Skeleton, Stack,
    Switch, Tabs, Tab, InputBase, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography, Menu,
    LinearProgress,
    MenuItem, ListItemIcon,
} from "@mui/material";
import dayGridPlugin from "@fullcalendar/daygrid";
import interactionPlugin, { DateClickArg, Draggable, DropArg } from "@fullcalendar/interaction";
import FullCalendar from "@fullcalendar/react";
import React, { useMemo, useState, useCallback, useRef } from "react";
import { createPortal } from 'react-dom';
import { alpha } from '@mui/material/styles';
import { taskWindow } from '../../../shared/taskWindow.ts';
import { Task, TaskUpdate } from "../types/Task.tsx";
import { useTheme } from "@mui/material";
import {
    DayCellContentArg,
    DayCellMountArg,
    DayHeaderContentArg,
    DatesSetArg,
    EventApi,
    EventClickArg,
    EventContentArg,
    EventDropArg,
    EventMountArg,
    MoreLinkMountArg,
} from '@fullcalendar/core';
import { TaskToCreate } from "../types/TaskToCreate.tsx";
import { TaskGroup } from "../types/TaskGroup.ts";
import { StatDefinition, StatEntry } from "../types/Stats.ts";
import { DateStatCheckIn } from "./stats/DateStatCheckIn.tsx";
import { statService } from "../services/api/statService.ts";
import { addDays, addMonths, differenceInCalendarDays, format, isAfter, isSameDay as isSameDayDate, startOfDay, startOfMonth, startOfWeek, subDays } from "date-fns";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDateFns } from "@mui/x-date-pickers/AdapterDateFns";
import { DateTimePicker } from "@mui/x-date-pickers/DateTimePicker";
import { TimePicker } from "@mui/x-date-pickers/TimePicker";
import FilterListIcon from '@mui/icons-material/FilterList';
import CheckIcon from '@mui/icons-material/Check';
import CenterFocusStrongIcon from '@mui/icons-material/CenterFocusStrong';
import SaveAsIcon from '@mui/icons-material/SaveAs';
import ViewDayIcon from '@mui/icons-material/ViewDay';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import ReplayIcon from '@mui/icons-material/Replay';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import DownloadRoundedIcon from '@mui/icons-material/DownloadRounded';
import {
    CalendarEvent,
    CalendarEventInput,
    CalendarEventOccurrenceMoveInput,
    CalendarEventReminderScope,
    CalendarEventStatus,
} from "../types/CalendarEvent.ts";
import { DayTemplate, DayTemplateApplication, DayTemplateRequest } from "../types/DayTemplate.ts";
import { CalendarEventForm } from "./calendar/CalendarEventForm.tsx";
import { importedEventPresentation } from "./calendar/importedEventPresentation.ts";
import { DayTemplateCreationDialog } from "./calendar/DayTemplateCreationDialog.tsx";
import { DAY_TEMPLATE_DRAG_TYPE, DayTemplatePanel, DayTemplatePreviewPopover } from "./calendar/DayTemplatePanel.tsx";
import { CalendarEventOccurrence, expandCalendarEvent } from "./calendar/recurrence.ts";
import { getBooleanChoiceColor } from "../services/statFeedback.ts";
import { dayService, taskService } from "../services/api";
import { AppDateField } from "./input/AppPickerFields";
import { timePopperSx } from "./input/pickerPopperStyles";
import { TaskRecurrenceCustomOptions, TaskRecurrencePicker } from "./task/TaskRecurrencePicker";
import { ScopeChoice } from './task/when/ScopeChoice';
import type { ChangeScope } from './task/when/whenModel';
import { TaskReminderPicker } from "./task/TaskReminderPicker";
import { useEventSizeRemeasure } from './calendar/useEventSizeRemeasure';
import { WeekPlanner } from './calendar/week-plan/WeekPlanner';
import { weekDays, type CalendarItem } from './calendar/week-plan/weekPlan';
import { isRepeatingEvent, planEventMove, type MoveScope, type TimeSpan } from './calendar/eventMove';
import { MoveScopeDialog } from './calendar/MoveScopeDialog';
import { applyTemplateToDates, templateAppliedMessage } from './calendar/templateApplication';
import { CalendarHeader, type CalendarTimeframe } from './calendar/CalendarHeader';
import { CalendarTaskForm } from './calendar/CalendarTaskForm';
import { defaultTaskRecurrence, TaskRecurrenceDraft } from "../types/TaskRecurrence";
import { TaskSeries } from "../types/TaskSeries";
import { DayCalendarEntry } from "../types/DayEntity";
import { taskDateKey } from "../services/utils/taskDate";
import { CALENDAR_COLORS, Calendar, calendarColorHex } from '../types/Calendar';
import { CalendarChipSelect } from './calendar/CalendarSelect';
import { useActivities } from '../hooks/useActivities';
import { activityHex } from './activity/activityColors';
import { plannedTimeBorder, plannedTimeFill, type PlannedTimeKind } from './day/timelineStyles';
import {
    isCalendarDailyTaskVisible,
    isCalendarStatTaskVisible,
} from '../services/utils/calendarStatTaskVisibility';
import { includeDirectStatChildren } from '../services/utils/statDefinitionHierarchy';
import { recurrenceDraftFromSeries, recurrenceDraftsEqual } from '../services/utils/taskRecurrenceDraft';

import {
    readCalendarDisplayPreferences,
    writeCalendarDisplayPreferences,
    type CalendarDisplayPreferences,
    type CalendarDisplaySettings,
    type CalendarDisplayView,
    type TaskStatusFilter,
} from './calendar/calendarDisplayPreferences';
import { expandDayReveal } from './calendar/monthCalendarMotion';
import {
    PRIORITY_OPTIONS,
    calendarEventTextColor,
    calendarEventTimeLabel,
    importedEventReminderStart,
    isImportedEventPast,
    priorityBucket,
    statEventValue,
    taskDateTimeOnDate,
} from './calendar/monthCalendarItems';
import { CalendarLoadingState } from './calendar/CalendarLoadingState';
import { backgroundWork } from '../services/backgroundWork';
type MonthCalenderProps = {
    tasks: Task[],
    groups: TaskGroup[],
    events: CalendarEvent[],
    calendars: Calendar[],
    calendarManager?: React.ReactNode,
    onExportEvents: () => Promise<void>,
    onCreateTask: (task: TaskToCreate) => Promise<void>,
    onDeleteTask: (taskId: string) => Promise<void>,
    onDeleteTaskOccurrence: (taskId: string) => Promise<void>,
    onDeleteTaskFutureOccurrences: (taskId: string) => Promise<void>,
    onUpdateTask: (taskId: string, updates: TaskUpdate) => Promise<void>,
    onCreateEvent: (event: CalendarEventInput) => Promise<void>,
    onUpdateEvent: (eventId: string, event: CalendarEventInput) => Promise<void>,
    onUpdateImportedEventReminder: (
        eventId: string,
        minutesBefore: number | null,
        scope: CalendarEventReminderScope,
    ) => Promise<CalendarEvent[]>,
    onMoveEventOccurrence: (eventId: string, occurrenceKey: string, move: CalendarEventOccurrenceMoveInput) => Promise<void>,
    onDeleteEvent: (eventId: string) => Promise<void>,
    onCancelEventOccurrence: (eventId: string, occurrenceKey: string) => Promise<void>,
    onRestoreEventOccurrence: (eventId: string, occurrenceKey: string) => Promise<void>,
    onUpdateEventOccurrenceStatus: (eventId: string, occurrenceKey: string, status: CalendarEventStatus) => Promise<void>,
    onDeleteEventOccurrence: (eventId: string, occurrenceKey: string) => Promise<void>,
    onDeleteEventFutureOccurrences: (eventId: string, occurrenceKey: string) => Promise<void>,
    dayTemplates: DayTemplate[],
    onCreateDayTemplate: (request: DayTemplateRequest) => Promise<void>,
    onUpdateDayTemplate: (templateId: string, request: DayTemplateRequest) => Promise<void>,
    onDeleteDayTemplate: (templateId: string) => Promise<void>,
    onApplyDayTemplate: (templateId: string, date: string) => Promise<DayTemplateApplication>,
    onUndoDayTemplate: (application: DayTemplateApplication) => Promise<void>,
    statDefinitions?: StatDefinition[],
    loading?: boolean,
    isLoading?: boolean,
    onRefreshTasks?: () => Promise<void>,
    onOpenDay?: (date: string) => void,
    // Adds a Day button to the toolbar; the timeline itself lives outside FullCalendar.
    onOpenDayView?: (date: string) => void,
    initialView?: 'dayGridWeek' | 'dayGridMonth',
    initialDate?: string,
}

type CreateTab = 'event' | 'task' | 'stats';

type CalendarItemTarget =
    | { eventType: 'task'; taskId: string; top: number; left: number }
    | { eventType: 'calendarEvent'; eventId: string; occurrenceKey: string; top: number; left: number };

type MoreDayPopoverState = {
    date: string;
    anchorElement: HTMLElement;
    viewportElement: HTMLElement;
    anchorPosition: { top: number; left: number };
    width: number;
    events: EventApi[];
};

export function MonthCalendar({
    tasks, groups, events, calendars, calendarManager, onExportEvents, onCreateTask, onDeleteTask, onDeleteTaskOccurrence, onDeleteTaskFutureOccurrences, onUpdateTask, onCreateEvent, onUpdateEvent, onUpdateImportedEventReminder, onDeleteEvent,
    onMoveEventOccurrence,
    onCancelEventOccurrence, onRestoreEventOccurrence, onUpdateEventOccurrenceStatus, onDeleteEventOccurrence, onDeleteEventFutureOccurrences,
    dayTemplates, onCreateDayTemplate, onUpdateDayTemplate, onDeleteDayTemplate, onApplyDayTemplate, onUndoDayTemplate,
    statDefinitions, loading = false, isLoading = false, onRefreshTasks, onOpenDay, onOpenDayView, initialView = 'dayGridMonth', initialDate,
}: MonthCalenderProps) {
    const theme = useTheme();
    const activities = useActivities();
    const calendarEventFillStyles = useMemo(() => {
        const fills = CALENDAR_COLORS.map(option => ({
            className: `calendar-event-fill-${option.value}`,
            taskClassName: `calendar-task-color-${option.value}`,
            color: calendarColorHex(option.value, theme.palette.primary.main),
            textColor: calendarEventTextColor(calendarColorHex(option.value, theme.palette.primary.main)),
        }));
        const rules = fills.flatMap(({ className, taskClassName, color, textColor }) => [
            [`& .fc .${className}`, {
                backgroundColor: `${color} !important`,
                borderColor: `${color} !important`,
                color: `${textColor} !important`,
            }],
            [`& .fc .${className} .fc-event-main`, { color: `${textColor} !important` }],
            [`& .fc .${taskClassName}`, { borderLeftColor: `${color} !important` }],
            [`& .fc .${className}.calendar-tentative-event`, {
                backgroundColor: `${color}70 !important`,
            }],
            [`& .fc .${className}.calendar-cancelled-event`, {
                backgroundColor: `${alpha(theme.palette.text.disabled, 0.2)} !important`,
                borderColor: `${theme.palette.error.main} !important`,
                borderStyle: 'dotted !important',
                color: `${theme.palette.text.secondary} !important`,
            }],
            [`& .fc .${className}.calendar-cancelled-event .fc-event-main`, {
                color: `${theme.palette.text.secondary} !important`,
            }],
        ]);
        return Object.fromEntries(rules);
    }, [
        theme.palette.error.main,
        theme.palette.primary.main,
        theme.palette.text.disabled,
        theme.palette.text.secondary,
    ]);
    const visibleCalendars = useMemo(() => calendars.filter(calendar => calendar.visible), [calendars]);
    const visibleCalendarIds = useMemo(() => new Set(visibleCalendars.map(calendar => calendar.id)), [visibleCalendars]);
    const availableStatDefinitions = useMemo(
        () => (statDefinitions ?? []).filter(definition => !definition.archived),
        [statDefinitions],
    );
    const [initialDisplayPreferences] = useState(readCalendarDisplayPreferences);
    const [editingDate, setEditingDate] = useState<string | null>(null);
    const [editingDialogOpen, setEditingDialogOpen] = useState(false);
    // Times of a span drawn out in the week planner, so a new event starts there.
    const [creationSpan, setCreationSpan] = useState<{ start: string; end: string } | null>(null);
    const [moveScopeRequest, setMoveScopeRequest] = useState<{ title: string; resolve: (scope: MoveScope | null) => void } | null>(null);
    const [calendarPopupAnchorPosition, setCalendarPopupAnchorPosition] = useState<{ top: number; left: number } | null>(null);
    const [taskCreationError, setTaskCreationError] = useState<string | null>(null);
    const [activeTab, setActiveTab] = useState<CreateTab>('event');
    const [creationName, setCreationName] = useState('');
    const [selectedEventSelection, setSelectedEventSelection] = useState<{
        eventId: string;
        occurrenceKey: string;
    } | null>(null);
    const [selectedEventDialogOpen, setSelectedEventDialogOpen] = useState(false);
    const [importedReminderError, setImportedReminderError] = useState<{ eventId: string; message: string } | null>(null);
    const importedReminderMutationVersionRef = useRef(0);
    const [importedReminderScopeSelection, setImportedReminderScopeSelection] = useState<{
        eventId: string;
        scope: CalendarEventReminderScope;
    } | null>(null);
    const [selectedTaskGroupId, setSelectedTaskGroupId] = useState<string | null>(null);
    const [selectedTaskGroupDate, setSelectedTaskGroupDate] = useState<string | null>(null);
    const [selectedTaskGroupDialogOpen, setSelectedTaskGroupDialogOpen] = useState(false);
    const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
    const [selectedTaskSnapshot, setSelectedTaskSnapshot] = useState<Task | null>(null);
    const [taskDialogOpen, setTaskDialogOpen] = useState(false);
    const [taskDraft, setTaskDraft] = useState<Partial<Task> | null>(null);
    const [taskPriorityScopeRequest, setTaskPriorityScopeRequest] = useState<{
        anchorEl: HTMLElement;
        importance: number;
    } | null>(null);
    const [taskPriorityScope, setTaskPriorityScope] = useState<'occurrence' | 'series' | null>(null);
    const [taskReminderScope, setTaskReminderScope] = useState<ChangeScope>('occurrence');
    const [taskCalendarScopeRequest, setTaskCalendarScopeRequest] = useState<{
        anchorEl: HTMLElement;
        calendarId: string;
    } | null>(null);
    const [taskCalendarScope, setTaskCalendarScope] = useState<'occurrence' | 'series' | null>(null);
    const [taskSaveError, setTaskSaveError] = useState<string | null>(null);
    const [taskSaving, setTaskSaving] = useState(false);
    const [taskDeleteConfirmationOpen, setTaskDeleteConfirmationOpen] = useState(false);
    const [taskDeleteAnchorPosition, setTaskDeleteAnchorPosition] = useState<{ top: number; left: number } | null>(null);
    const [taskDeleteMenuAnchor, setTaskDeleteMenuAnchor] = useState<HTMLElement | null>(null);
    const [taskDeleteScope, setTaskDeleteScope] = useState<'occurrence' | 'future' | 'series' | null>(null);
    const [taskDeleteError, setTaskDeleteError] = useState<string | null>(null);
    const [taskDeleting, setTaskDeleting] = useState(false);
    const [recurrenceDraft, setRecurrenceDraft] = useState<TaskRecurrenceDraft>(defaultTaskRecurrence);
    const [recurrenceLoading, setRecurrenceLoading] = useState(false);
    const [recurrenceError, setRecurrenceError] = useState<string | null>(null);
    const recurrenceDraftRef = useRef<TaskRecurrenceDraft>(defaultTaskRecurrence());
    const recurrenceOriginalDraftRef = useRef<TaskRecurrenceDraft>(defaultTaskRecurrence());
    const recurrenceDraftDirtyRef = useRef(false);
    const taskSeriesRef = useRef<TaskSeries | null>(null);
    const taskCompletionMutationRef = useRef(0);
    const [displayPreferencesByView, setDisplayPreferencesByView] = useState<CalendarDisplayPreferences>(initialDisplayPreferences);
    const displayPreferencesRef = useRef(initialDisplayPreferences);
    const [filterAnchor, setFilterAnchor] = useState<HTMLElement | null>(null);
    const [exportingEvents, setExportingEvents] = useState(false);
    const [eventExportNotice, setEventExportNotice] = useState<'success' | 'error' | null>(null);
    const [showTemplatePanel, setShowTemplatePanel] = useState(false);
    const [templateCreationOpen, setTemplateCreationOpen] = useState(false);
    const [templateEditTarget, setTemplateEditTarget] = useState<DayTemplate | null>(null);
    const [templatePreviewAnchor, setTemplatePreviewAnchor] = useState<HTMLElement | null>(null);
    const [templatePreview, setTemplatePreview] = useState<DayTemplate | null>(null);
    const [templateSourceDate, setTemplateSourceDate] = useState(format(new Date(), 'yyyy-MM-dd'));
    const [templateActionError, setTemplateActionError] = useState<string | null>(null);
    const [dayContextMenu, setDayContextMenu] = useState<{ date: string; top: number; left: number } | null>(null);
    const [calendarItemContextMenu, setCalendarItemContextMenu] = useState<CalendarItemTarget | null>(null);
    const [calendarDeleteScopeTarget, setCalendarDeleteScopeTarget] = useState<CalendarItemTarget | null>(null);
    const [calendarDeleteTarget, setCalendarDeleteTarget] = useState<CalendarItemTarget | null>(null);
    const [calendarDeleteScope, setCalendarDeleteScope] = useState<'occurrence' | 'future' | 'series' | null>(null);
    const [calendarDeleteConfirmationOpen, setCalendarDeleteConfirmationOpen] = useState(false);
    const [calendarDeleteError, setCalendarDeleteError] = useState<string | null>(null);
    const [calendarDeleting, setCalendarDeleting] = useState(false);
    const [moreDayPopover, setMoreDayPopover] = useState<MoreDayPopoverState | null>(null);
    const [completedDayTasksExpanded, setCompletedDayTasksExpanded] = useState(false);
    const [applyingTemplateId, setApplyingTemplateId] = useState<string | null>(null);
    const [templateFeedback, setTemplateFeedback] = useState<{
        id: number;
        applications: DayTemplateApplication[];
        message: string;
        undoing: boolean;
        severity: 'success' | 'error';
    } | null>(null);
    const templateFeedbackIdRef = useRef(0);
    const applyingTemplateRef = useRef<string | null>(null);
    const onApplyDayTemplateRef = useRef(onApplyDayTemplate);
    const moveExpandedCalendarItemToDateRef = useRef<(eventApi: EventApi, targetDate: Date) => Promise<boolean>>(
        async () => false,
    );
    const dayCellListenersRef = useRef(new Map<HTMLElement, {
        dragOver: (event: DragEvent) => void;
        dragLeave: (event: DragEvent) => void;
        drop: (event: DragEvent) => void;
        contextMenu: (event: MouseEvent) => void;
    }>());
    const eventContextMenuListenersRef = useRef(new Map<HTMLElement, (event: MouseEvent) => void>());
    const calendarRef = useRef<FullCalendar | null>(null);
    const calendarFrameRef = useRef<HTMLDivElement | null>(null);
    const initiallyCenteredTodayRef = useRef(false);
    const moreLinkClickListenersRef = useRef(new Map<HTMLElement, (event: MouseEvent) => void>());
    const moreDayPopoverRef = useRef<HTMLDivElement | null>(null);

    React.useEffect(() => {
        if (!moreDayPopover || !moreDayPopoverRef.current) return;

        const draggable = new Draggable(moreDayPopoverRef.current, {
            itemSelector: '[data-calendar-draggable-item="true"]',
            eventData: element => ({
                title: element.dataset.calendarItemTitle || 'Calendar item',
                create: false,
            }),
        });
        return () => draggable.destroy();
    }, [moreDayPopover]);

    React.useEffect(() => {
        if (!moreDayPopover) return;

        const closeOnOutsideClick = (event: MouseEvent) => {
            if (!moreDayPopoverRef.current?.contains(event.target as Node)) {
                setMoreDayPopover(null);
            }
        };
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setMoreDayPopover(null);
        };

        document.addEventListener('mousedown', closeOnOutsideClick);
        document.addEventListener('keydown', closeOnEscape);
        return () => {
            document.removeEventListener('mousedown', closeOnOutsideClick);
            document.removeEventListener('keydown', closeOnEscape);
        };
    }, [moreDayPopover]);

    React.useLayoutEffect(() => {
        if (!moreDayPopover) return;

        const syncToDayCell = () => {
            if (!moreDayPopover.anchorElement.isConnected || !moreDayPopover.viewportElement.isConnected) {
                setMoreDayPopover(null);
                return;
            }
            const popover = moreDayPopoverRef.current;
            if (!popover) return;
            const rect = moreDayPopover.anchorElement.getBoundingClientRect();
            const margin = 12;
            const viewportRect = moreDayPopover.viewportElement.getBoundingClientRect();
            const topBoundary = Math.max(margin, viewportRect.top);
            const bottomBoundary = Math.min(window.innerHeight - margin, viewportRect.bottom);
            const availableHeight = Math.max(0, bottomBoundary - topBoundary);
            const width = Math.min(rect.width, Math.max(0, window.innerWidth - margin * 2));
            popover.style.width = `${width}px`;
            popover.style.maxHeight = `${availableHeight}px`;
            popover.style.minHeight = `${Math.min(rect.height, availableHeight)}px`;

            const height = popover.getBoundingClientRect().height;
            const maxTop = Math.max(topBoundary, bottomBoundary - height);
            const maxLeft = Math.max(margin, window.innerWidth - width - margin);
            popover.style.top = `${Math.max(topBoundary, Math.min(rect.top, maxTop))}px`;
            popover.style.left = `${Math.max(margin, Math.min(rect.left, maxLeft))}px`;
        };

        syncToDayCell();
        const observer = new ResizeObserver(syncToDayCell);
        observer.observe(moreDayPopover.viewportElement);
        if (moreDayPopoverRef.current) observer.observe(moreDayPopoverRef.current);
        document.addEventListener('scroll', syncToDayCell, true);
        window.addEventListener('resize', syncToDayCell);
        return () => {
            observer.disconnect();
            document.removeEventListener('scroll', syncToDayCell, true);
            window.removeEventListener('resize', syncToDayCell);
        };
    }, [moreDayPopover]);

    React.useEffect(() => {
        onApplyDayTemplateRef.current = onApplyDayTemplate;
    }, [onApplyDayTemplate]);
    const [calendarRange, setCalendarRange] = useState({
        start: startOfMonth(new Date()),
        end: addMonths(startOfMonth(new Date()), 1),
    });
    const [isWeekView, setIsWeekView] = useState(initialView === 'dayGridWeek');
    const [calendarTitle, setCalendarTitle] = useState(() => format(initialDate ? new Date(`${initialDate}T12:00:00`) : new Date(), 'MMMM yyyy'));
    const [todayInView, setTodayInView] = useState(true);
    const [dayCalendarEntries, setDayCalendarEntries] = useState<DayCalendarEntry[]>([]);
    const [statEntries, setStatEntries] = useState<StatEntry[]>([]);
    const [statRefreshKey, setStatRefreshKey] = useState(0);
    const displayView: CalendarDisplayView = isWeekView ? 'week' : 'month';
    const {
        showTasks,
        showStatTasks,
        showDailyRecurringTasks,
        showStats,
        showChunks,
        taskStatus,
        priorityFilters,
        selectedStatIds,
    } = displayPreferencesByView[displayView];
    const updateDisplayPreferences = useCallback((updates: Partial<CalendarDisplaySettings>) => {
        const nextPreferences = {
            ...displayPreferencesRef.current,
            [displayView]: {
                ...displayPreferencesRef.current[displayView],
                ...updates,
            },
        };
        displayPreferencesRef.current = nextPreferences;
        setDisplayPreferencesByView(nextPreferences);
        writeCalendarDisplayPreferences(nextPreferences);
    }, [displayView]);
    const updateDisplayPreferencesFromCurrentView = useCallback((update: (current: CalendarDisplaySettings) => Partial<CalendarDisplaySettings>) => {
        updateDisplayPreferences(update(displayPreferencesRef.current[displayView]));
    }, [displayView, updateDisplayPreferences]);
    const selectedStatIdsForDisplay = useMemo(
        () => includeDirectStatChildren(
            selectedStatIds ?? availableStatDefinitions.map(definition => definition.id),
            availableStatDefinitions,
        ),
        [availableStatDefinitions, selectedStatIds]
    );
    const selectedStatDefinitions = useMemo(
        () => availableStatDefinitions.filter(definition => selectedStatIdsForDisplay.includes(definition.id)),
        [availableStatDefinitions, selectedStatIdsForDisplay]
    );
    const hasVisibleStats = showStats && selectedStatDefinitions.length > 0;
    const isFutureDate = editingDate
        ? isAfter(startOfDay(new Date(editingDate + 'T12:00:00')), startOfDay(new Date()))
        : true;
    const selectedTask = useMemo(
        () => tasks.find(task => task.taskId === selectedTaskId)
            ?? (selectedTaskSnapshot?.taskId === selectedTaskId ? selectedTaskSnapshot : null),
        [selectedTaskId, selectedTaskSnapshot, tasks]
    );
    const selectedCalendarEvent = useMemo(
        () => events.find(event => event.id === selectedEventSelection?.eventId) ?? null,
        [events, selectedEventSelection]
    );
    const importedReminderScope = selectedCalendarEvent
        && importedReminderScopeSelection?.eventId === selectedCalendarEvent.id
        ? importedReminderScopeSelection.scope
        : 'EVENT';
    const selectedImportedEventPresentation = useMemo(
        () => selectedCalendarEvent?.sourceId
            ? importedEventPresentation(selectedCalendarEvent.title, selectedCalendarEvent.description)
            : null,
        [selectedCalendarEvent]
    );
    const selectedCalendarEventOccurrence = useMemo<CalendarEventOccurrence | null>(() => {
        if (!selectedCalendarEvent || !selectedEventSelection) return null;
        return expandCalendarEvent(selectedCalendarEvent, calendarRange.start, calendarRange.end)
            .find(occurrence => occurrence.occurrenceKey === selectedEventSelection.occurrenceKey) ?? null;
    }, [calendarRange.end, calendarRange.start, selectedCalendarEvent, selectedEventSelection]);
    const selectedTaskGroup = useMemo(
        () => groups.find(group => group.groupId === selectedTaskGroupId) ?? null,
        [groups, selectedTaskGroupId]
    );

    React.useEffect(() => {
        let cancelled = false;
        setRecurrenceError(null);
        if (!selectedTaskId) {
            setRecurrenceLoading(false);
            taskSeriesRef.current = null;
            const emptyDraft = defaultTaskRecurrence();
            recurrenceDraftRef.current = emptyDraft;
            recurrenceOriginalDraftRef.current = emptyDraft;
            recurrenceDraftDirtyRef.current = false;
            setRecurrenceDraft(emptyDraft);
            return () => {
                cancelled = true;
            };
        }

        if (selectedTask?.optimisticRecurrence) {
            const nextDraft = selectedTask.optimisticRecurrence;
            setRecurrenceLoading(false);
            taskSeriesRef.current = null;
            recurrenceDraftRef.current = nextDraft;
            recurrenceOriginalDraftRef.current = nextDraft;
            recurrenceDraftDirtyRef.current = false;
            setRecurrenceDraft(nextDraft);
            return () => {
                cancelled = true;
            };
        }

        if (!selectedTask?.taskSeriesId) {
            const emptyDraft = defaultTaskRecurrence();
            setRecurrenceLoading(false);
            taskSeriesRef.current = null;
            recurrenceDraftRef.current = emptyDraft;
            recurrenceOriginalDraftRef.current = emptyDraft;
            recurrenceDraftDirtyRef.current = false;
            setRecurrenceDraft(emptyDraft);
            return () => {
                cancelled = true;
            };
        }

        setRecurrenceLoading(true);
        recurrenceDraftDirtyRef.current = false;
        taskService.getTaskSeries(selectedTaskId, selectedTask.taskSeriesId)
            .then(series => {
                if (cancelled) return;
                if (!series) {
                    setRecurrenceError('Unable to load recurrence.');
                    return;
                }
                const nextDraft = recurrenceDraftFromSeries(series);
                taskSeriesRef.current = series;
                recurrenceOriginalDraftRef.current = nextDraft;
                if (!recurrenceDraftDirtyRef.current) {
                    recurrenceDraftRef.current = nextDraft;
                    setRecurrenceDraft(nextDraft);
                }
            })
            .catch(() => {
                if (!cancelled) setRecurrenceError('Unable to load recurrence.');
            })
            .finally(() => {
                if (!cancelled) setRecurrenceLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [selectedTask?.optimisticRecurrence, selectedTask?.taskSeriesId, selectedTaskId]);
    const taskGroupByTaskId = useMemo(() => {
        const groupByTaskId = new Map<string, TaskGroup>();
        [...groups]
            .sort((first, second) => first.displayOrder - second.displayOrder)
            .forEach(group => {
                group.taskIds.forEach(taskId => {
                    if (!groupByTaskId.has(taskId)) groupByTaskId.set(taskId, group);
                });
            });
        return groupByTaskId;
    }, [groups]);

    React.useEffect(() => {
        let cancelled = false;
        if (!hasVisibleStats) {
            setStatEntries([]);
            return () => { cancelled = true; };
        }

        const from = format(calendarRange.start, 'yyyy-MM-dd');
        const to = format(subDays(calendarRange.end, 1), 'yyyy-MM-dd');
        Promise.all(selectedStatDefinitions.map(definition => statService.getEntries(definition.id, from, to)))
            .then(entriesByDefinition => {
                if (!cancelled) setStatEntries(entriesByDefinition.flat());
            })
            .catch(error => {
                if (!cancelled) console.error('Failed to load calendar statistics:', error);
            });

        return () => { cancelled = true; };
    }, [calendarRange.end, calendarRange.start, hasVisibleStats, selectedStatDefinitions, statRefreshKey]);

    React.useEffect(() => {
        const controller = new AbortController();
        const from = format(calendarRange.start, 'yyyy-MM-dd');
        const to = format(subDays(calendarRange.end, 1), 'yyyy-MM-dd');
        dayService.getCalendarDays(from, to, controller.signal)
            .then(entries => setDayCalendarEntries(entries))
            .catch(error => {
                if (error?.name !== 'AbortError') {
                    console.error('Failed to load calendar day markers:', error);
                }
            });

        return () => controller.abort();
    }, [calendarRange.end, calendarRange.start]);

    const calendarTasks = useMemo(() => tasks.filter(task => {
        if (!visibleCalendarIds.has(task.calendarId ?? '')) return false;
        if (!task.scheduledPerformDateTime) return false;
        const matchesStatus = taskStatus === 'all'
            || (taskStatus === 'open' && !task.completed)
            || (taskStatus === 'completed' && task.completed);
        if (!matchesStatus) return false;
        return priorityFilters.includes(priorityBucket(task.importance));
    }), [priorityFilters, taskStatus, tasks, visibleCalendarIds]);

    const calendarDisplayTasks = useMemo(() => {
        const selectedIds = new Set(selectedStatIdsForDisplay);
        return calendarTasks.filter(task => isCalendarDailyTaskVisible(task, showDailyRecurringTasks)
            && isCalendarStatTaskVisible(task, availableStatDefinitions, selectedIds, showStatTasks));
    }, [availableStatDefinitions, calendarTasks, selectedStatIdsForDisplay, showDailyRecurringTasks, showStatTasks]);

    const handleExportEvents = async () => {
        if (exportingEvents || events.length === 0) return;
        setExportingEvents(true);
        try {
            await onExportEvents();
            setEventExportNotice('success');
        } catch (error) {
            console.error('Failed to export calendar events:', error);
            setEventExportNotice('error');
        } finally {
            setExportingEvents(false);
        }
    };

    const selectedTaskGroupTasks = useMemo(() => {
        if (!selectedTaskGroup) return [];
        if (!selectedTaskGroupDate) return [];

        const taskById = new Map(calendarDisplayTasks.map(task => [task.taskId, task]));
        return selectedTaskGroup.taskIds
            .map(taskId => taskById.get(taskId))
            .filter((task): task is Task => task !== undefined
                && taskDateKey(task.scheduledPerformDateTime!) === selectedTaskGroupDate);
    }, [calendarDisplayTasks, selectedTaskGroup, selectedTaskGroupDate]);

    const calendarEvents = useMemo(() => {
        const taskById = new Map(calendarDisplayTasks.map(task => [task.taskId, task]));
        const tasksByGroupAndDate = new Map<string, { group: TaskGroup; date: string; tasks: Task[] }>();
        calendarDisplayTasks.forEach(task => {
            const group = taskGroupByTaskId.get(task.taskId);
            if (!group) return;
            const date = taskDateKey(task.scheduledPerformDateTime!);
            const key = `${group.groupId}\u0000${date}`;
            const entry = tasksByGroupAndDate.get(key);
            if (entry) entry.tasks.push(task);
            else tasksByGroupAndDate.set(key, { group, date, tasks: [task] });
        });
        const isThreadOrStatGroup = (group: TaskGroup, groupTasks: Task[]) => Boolean(
            group.linkedToMentalThread || group.isStatGroup || groupTasks.some(task => task.mentalThreadId),
        );
        const singletonOriginTaskIds = new Set<string>();
        const groupEntries = Array.from(tasksByGroupAndDate.values()).filter(({ group, tasks: groupTasks }) => {
            if (!isThreadOrStatGroup(group, groupTasks) || groupTasks.length !== 1) return true;
            singletonOriginTaskIds.add(groupTasks[0].taskId);
            return false;
        });
        const visibleEvents = events.filter(event => visibleCalendarIds.has(event.calendarId)
            && (showChunks || (!event.activityId && !event.taskId)));
        const eventEntries = visibleEvents.flatMap(event => {
            const calendar = calendars.find(candidate => candidate.id === event.calendarId);
            const calendarColor = calendarColorHex(calendar?.color, theme.palette.primary.main);
            const calendarFillClass = `calendar-event-fill-${calendar?.color ?? 'accent'}`;
            // Planned time (an activity chunk or focus planned for a task) is shaded in grey pencil
            // instead of filled like an event; an activity chunk keeps its colour on the leading edge.
            const plannedKind: PlannedTimeKind | null = event.taskId ? 'focus' : event.activityId ? 'activity' : null;
            const chunkActivity = plannedKind === 'activity'
                ? activities?.find(activity => activity.id === event.activityId)
                : undefined;
            const chunkColor = plannedKind === 'activity' ? activityHex(chunkActivity?.color, calendarColor) : null;
            return expandCalendarEvent(event, calendarRange.start, calendarRange.end).map(occurrence => ({
            id: occurrence.id,
            title: event.title,
            start: occurrence.start,
            end: occurrence.end,
            allDay: occurrence.allDay,
            backgroundColor: occurrence.status === 'CANCELLED'
                ? alpha(theme.palette.text.disabled, 0.2)
                : plannedKind
                    ? 'transparent'
                    : occurrence.status === 'TENTATIVE'
                        ? `${calendarColor}70`
                        : calendarColor,
            borderColor: occurrence.status === 'CANCELLED'
                ? theme.palette.error.main
                : plannedKind
                    ? alpha(theme.palette.text.primary, plannedKind === 'focus' ? 0.35 : 0.2)
                    : calendarColor,
            textColor: occurrence.status === 'CANCELLED'
                ? theme.palette.text.secondary
                : plannedKind
                    ? theme.palette.text.primary
                    : theme.palette.primary.contrastText,
            editable: !event.sourceId,
            startEditable: !event.sourceId,
            durationEditable: false,
            classNames: [
                plannedKind ? `calendar-planned-${plannedKind}` : calendarFillClass,
                occurrence.status === 'CANCELLED'
                    ? 'calendar-cancelled-event'
                    : occurrence.status === 'TENTATIVE'
                        ? 'calendar-tentative-event'
                        : 'calendar-accent-event',
            ],
            extendedProps: {
                eventType: 'calendarEvent',
                eventTypeOrder: 0,
                calendarEventId: event.id,
                calendarEventOccurrenceKey: occurrence.occurrenceKey,
                calendarEventOccurrenceDate: occurrence.occurrenceDate,
                calendarEventOccurrenceStatus: occurrence.status,
                status: occurrence.status,
                plannedKind,
                chunkColor,
                fullDescription: plannedKind === 'focus'
                    ? `${event.title} · planned focus`
                    : plannedKind === 'activity'
                    ? `${event.title} · ${chunkActivity?.name ?? 'Activity'} chunk`
                    : event.sourceId
                    ? `${event.title} · ${occurrence.status.toLowerCase()}`
                    : `${event.description || event.title} · ${occurrence.status.toLowerCase()}`,
            },
            }));
        });

        const groupEvents = showTasks
            ? groupEntries.map(({ group, date }) => ({
                id: `group-${group.groupId}-${date}`,
                title: group.name,
                date,
                groupId: group.groupId,
                backgroundColor: 'transparent',
                borderColor: theme.palette.divider,
                textColor: theme.palette.text.primary,
                classNames: ['calendar-neutral-event'],
                extendedProps: {
                    eventType: 'taskGroup',
                    eventTypeOrder: 1,
                    groupId: group.groupId,
                    groupOrder: group.displayOrder,
                    fullDescription: group.name,
                    completed: group.taskIds.length > 0
                        && group.taskIds.map(taskId => taskById.get(taskId)).filter(Boolean).length > 0
                        && group.taskIds.map(taskId => taskById.get(taskId)).filter((task): task is Task => Boolean(task))
                            .every(task => task.completed),
                },
            }))
            : [];

        const taskEvents = showTasks
            ? calendarDisplayTasks
                .filter(task => !taskGroupByTaskId.has(task.taskId) || singletonOriginTaskIds.has(task.taskId))
                .map(task => {
                    const taskName = task.name || 'Untitled Task';
                    const taskCalendar = calendars.find(calendar => calendar.id === task.calendarId);
                    const calendarColor = calendarColorHex(
                        taskCalendar?.color,
                        theme.palette.primary.main
                    );
                    const window = taskWindow(task);
                    if (window) {
                        // Any day of the window will do: drawn as a task whose track runs through the
                        // window, fading toward a solid cap on the last day.
                        const until = format(new Date(`${window.end}T12:00:00`), 'EEE d');
                        return {
                            id: task.taskId,
                            title: taskName,
                            start: window.start,
                            end: format(addDays(new Date(`${window.end}T12:00:00`), 1), 'yyyy-MM-dd'),
                            allDay: true,
                            display: 'block',
                            backgroundColor: 'transparent',
                            borderColor: calendarColor,
                            textColor: theme.palette.text.primary,
                            editable: false,
                            classNames: [
                                'calendar-task-event',
                                'calendar-task-window',
                                `calendar-task-color-${taskCalendar?.color ?? 'accent'}`,
                            ],
                            extendedProps: {
                                eventType: 'task',
                                eventTypeOrder: 1,
                                fullDescription: `${taskName}, any day until ${until}`,
                                completed: task.completed,
                                windowColor: calendarColor,
                                windowUntil: until,
                            },
                        };
                    }
                    return {
                        id: task.taskId,
                        title: taskName,
                        start: task.scheduledPerformDateTime!,
                        allDay: false,
                        // Tasks are point-in-time items; otherwise FullCalendar's default
                        // one-hour duration can turn a late-night task into a multi-day bar.
                        display: 'list-item',
                        backgroundColor: 'transparent',
                        borderColor: calendarColor,
                        textColor: theme.palette.text.primary,
                        editable: true,
                        startEditable: true,
                        durationEditable: false,
                        classNames: [
                            'calendar-neutral-event',
                            'calendar-task-event',
                            `calendar-task-color-${taskCalendar?.color ?? 'accent'}`,
                        ],
                        extendedProps: {
                            eventType: 'task',
                            eventTypeOrder: 1,
                            fullDescription: taskName,
                            completed: task.completed,
                        },
                    };
                })
            : [];

        const definitionById = new Map(availableStatDefinitions.map(definition => [definition.id, definition]));
        const statEvents = hasVisibleStats
            ? statEntries.flatMap(entry => {
                if (!selectedStatIdsForDisplay.includes(entry.statDefinitionId)) return [];
                const definition = definitionById.get(entry.statDefinitionId);
                if (!definition) return [];
                const value = statEventValue(definition, entry.value, entry.status);
                const color = definition.type === 'BOOLEAN'
                    ? theme.palette[getBooleanChoiceColor(definition, entry.value === 1 ? 1 : 0, entry.status)].main
                    : theme.palette.secondary.main;
                return [{
                    id: `stat-${entry.statDefinitionId}-${entry.date}`,
                    title: `${definition.name}: ${value}`,
                    date: entry.date,
                    backgroundColor: `${color}20`,
                    borderColor: color,
                    textColor: theme.palette.text.primary,
                    extendedProps: {
                        eventType: 'stat',
                        eventTypeOrder: 2,
                        date: entry.date,
                        fullDescription: `${definition.name}: ${value}`,
                    },
                }];
            })
            : [];

        return [...eventEntries, ...groupEvents, ...taskEvents, ...statEvents];
    }, [activities, availableStatDefinitions, calendarRange.end, calendarRange.start, calendarDisplayTasks, calendars, events, hasVisibleStats, selectedStatIdsForDisplay, showChunks, showTasks, statEntries, taskGroupByTaskId, theme.palette, visibleCalendarIds]);

    React.useLayoutEffect(() => {
        if (loading || initiallyCenteredTodayRef.current) return;
        // FullCalendar finishes measuring its rows during mount; scroll only its day-grid body.
        const frame = requestAnimationFrame(() => {
            const today = calendarFrameRef.current?.querySelector<HTMLElement>('.fc-daygrid-day.fc-day-today');
            const scroller = today?.closest<HTMLElement>('.fc-scroller');
            if (!today || !scroller || scroller.clientHeight === 0) return;
            const dayRect = today.getBoundingClientRect();
            const viewportRect = scroller.getBoundingClientRect();
            scroller.scrollTop += dayRect.top + dayRect.height / 2
                - viewportRect.top - scroller.clientHeight / 2;
            initiallyCenteredTodayRef.current = true;
        });
        return () => cancelAnimationFrame(frame);
    }, [calendarEvents, loading]);

    const dayTemplateByDate = useMemo(
        () => new Map(
            dayCalendarEntries
                .filter(entry => Boolean(entry.appliedTemplateId))
                .map(entry => [entry.date, entry] as const)
        ),
        [dayCalendarEntries]
    );

    const renderEventContent = useCallback((arg: EventContentArg) => {
        const eventType = arg.event.extendedProps.eventType;
        const isTaskEntity = eventType === 'task' || eventType === 'taskGroup';
        const isCalendarEvent = eventType === 'calendarEvent';
        const isTimedEntry = isCalendarEvent || eventType === 'task';
        const completed = arg.event.extendedProps.completed === true;
        return (
            <Box className="calendar-event-content">
                {isTaskEntity && completed && (
                    <CheckIcon
                        aria-label="Completed"
                        sx={{
                            color: theme.palette.success.main,
                            flexShrink: 0,
                            fontSize: '1rem',
                        }}
                    />
                )}
                {arg.event.extendedProps.plannedKind === 'focus' && (
                    <CenterFocusStrongIcon
                        aria-label="Planned focus"
                        sx={{ color: theme.palette.text.secondary, flexShrink: 0, fontSize: '0.95rem' }}
                    />
                )}
                <Box component="span" className="calendar-event-title">
                    {arg.event.title || 'Untitled'}
                </Box>
                {typeof arg.event.extendedProps.windowUntil === 'string' && arg.isStart && (
                    <Box component="span" className="calendar-task-window-until">
                        until {arg.event.extendedProps.windowUntil}
                    </Box>
                )}
                {isTimedEntry && !arg.event.allDay && arg.event.start && (
                    <Box component="span" className="calendar-event-time">
                        {calendarEventTimeLabel(arg.event.start)}
                    </Box>
                )}
            </Box>
        );
    }, [theme.palette.success.main, theme.palette.text.secondary]);

    const { watch: watchEventSize, unwatch: unwatchEventSize } = useEventSizeRemeasure(calendarRef);
    const handleEventDidMount = useCallback((info: EventMountArg) => {
        const fullDescription = info.event.extendedProps.fullDescription;
        info.el.setAttribute('title', fullDescription);
        info.el.style.cursor = 'pointer';
        const chunkColor = info.event.extendedProps.chunkColor;
        if (typeof chunkColor === 'string') info.el.style.setProperty('--chunk-color', chunkColor);
        const windowColor = info.event.extendedProps.windowColor;
        if (typeof windowColor === 'string') info.el.style.setProperty('--window-color', windowColor);
        watchEventSize(info.el);

        const eventType = info.event.extendedProps.eventType;
        if (eventType !== 'task' && eventType !== 'calendarEvent') return;

        const contextMenu = (event: MouseEvent) => {
            event.preventDefault();
            event.stopPropagation();
            info.el.blur();

            if (eventType === 'task') {
                setCalendarItemContextMenu({
                    eventType,
                    taskId: info.event.id,
                    top: event.clientY,
                    left: event.clientX,
                });
                return;
            }

            const eventId = info.event.extendedProps.calendarEventId;
            const occurrenceKey = info.event.extendedProps.calendarEventOccurrenceKey;
            if (typeof eventId !== 'string' || typeof occurrenceKey !== 'string') return;

            setCalendarItemContextMenu({
                eventType,
                eventId,
                occurrenceKey,
                top: event.clientY,
                left: event.clientX,
            });
        };

        info.el.addEventListener('contextmenu', contextMenu, true);
        eventContextMenuListenersRef.current.set(info.el, contextMenu);
    }, [watchEventSize]);

    const handleEventWillUnmount = useCallback((info: EventMountArg) => {
        unwatchEventSize(info.el);
        const contextMenu = eventContextMenuListenersRef.current.get(info.el);
        if (!contextMenu) return;
        info.el.removeEventListener('contextmenu', contextMenu, true);
        eventContextMenuListenersRef.current.delete(info.el);
    }, [unwatchEventSize]);

    const handleDateClick = useCallback((arg: DateClickArg) => {
        if (arg.jsEvent.target instanceof Element
            && arg.jsEvent.target.closest('.calendar-template-day-button')) {
            return;
        }
        setEditingDate(arg.dateStr);
        setCreationSpan(null);
        setCalendarPopupAnchorPosition({ top: arg.jsEvent.clientY, left: arg.jsEvent.clientX });
        setActiveTab('event');
        setCreationName('');
        setEditingDialogOpen(true);
    }, []);

    const closeEditingDialog = useCallback(() => {
        setEditingDialogOpen(false);
        setActiveTab('event');
        setCreationName('');
    }, []);

    const openTemplateCreation = useCallback((sourceDate?: string, anchorPosition?: { top: number; left: number }) => {
        setTemplateEditTarget(null);
        setTemplateSourceDate(sourceDate ?? (editingDialogOpen ? editingDate : null) ?? format(new Date(), 'yyyy-MM-dd'));
        setTemplateActionError(null);
        setCalendarPopupAnchorPosition(anchorPosition ?? null);
        setTemplateCreationOpen(true);
        setEditingDialogOpen(false);
    }, [editingDate, editingDialogOpen]);

    const openTemplateEdit = useCallback((template: DayTemplate, anchorPosition: { top: number; left: number }) => {
        setTemplatePreviewAnchor(null);
        setTemplatePreview(null);
        setTemplateEditTarget(template);
        setTemplateActionError(null);
        setCalendarPopupAnchorPosition(anchorPosition);
        setTemplateCreationOpen(true);
        setEditingDialogOpen(false);
    }, []);

    const openTemplatePreview = useCallback((anchorEl: HTMLElement, template: DayTemplate) => {
        setTemplateCreationOpen(false);
        setTemplateEditTarget(null);
        setTemplatePreview(template);
        setTemplatePreviewAnchor(anchorEl);
    }, []);

    const handleDayTemplateClick = useCallback((event: React.MouseEvent, entry: DayCalendarEntry) => {
        event.preventDefault();
        event.stopPropagation();
        const template = dayTemplates.find(item => item.id === entry.appliedTemplateId);
        if (template) {
            openTemplatePreview(event.currentTarget as HTMLElement, template);
            return;
        }
        setTemplateActionError(`${entry.appliedTemplateName ?? 'That template'} is no longer available.`);
        setShowTemplatePanel(true);
    }, [dayTemplates, openTemplatePreview]);

    const renderDayCellContent = useCallback((arg: DayCellContentArg) => {
        const entry = dayTemplateByDate.get(format(arg.date, 'yyyy-MM-dd'));
        return (
            <Box className="calendar-day-cell-header">
                {entry ? (
                    <IconButton
                        className="calendar-template-day-button"
                        size="small"
                        aria-label={`View ${entry.appliedTemplateName ?? 'applied'} template`}
                        title={entry.appliedTemplateName ?? 'View applied template'}
                        onClick={event => handleDayTemplateClick(event, entry)}
                    >
                        <ViewDayIcon fontSize="inherit" />
                    </IconButton>
                ) : <Box className="calendar-template-day-button-placeholder" />}
                <Box component="span" className="calendar-day-number">{arg.dayNumberText}</Box>
            </Box>
        );
    }, [dayTemplateByDate, handleDayTemplateClick]);

    const renderDayHeaderContent = useCallback((arg: DayHeaderContentArg) => {
        if (arg.view.type !== 'dayGridWeek') return arg.text;
        return (
            <Box component="span" className="calendar-week-header">
                <Box component="span" className="calendar-week-header-weekday">{format(arg.date, 'EEE')}</Box>
                <Box component="span" className="calendar-week-header-date">{format(arg.date, 'd')}</Box>
            </Box>
        );
    }, []);

    const handleSaveTemplate = useCallback(async (request: DayTemplateRequest) => {
        if (templateEditTarget) {
            await onUpdateDayTemplate(templateEditTarget.id, request);
            return;
        }
        await onCreateDayTemplate(request);
    }, [onCreateDayTemplate, onUpdateDayTemplate, templateEditTarget]);

    const applyTemplateToDays = useCallback(async (templateId: string, dates: string[]) => {
        if (applyingTemplateRef.current !== null || dates.length === 0) return;

        applyingTemplateRef.current = templateId;
        setApplyingTemplateId(templateId);
        setTemplateActionError(null);
        try {
            const { applied, failedDates } = await applyTemplateToDates(onApplyDayTemplateRef.current, templateId, dates);
            const appliedDates = new Set(applied.map(application => application.date));
            setDayCalendarEntries(current => [
                ...current.filter(entry => !appliedDates.has(entry.date)),
                ...applied.map(application => ({
                    date: application.date,
                    appliedTemplateId: application.templateId,
                    appliedTemplateName: application.templateName,
                })),
            ]);
            if (failedDates.length > 0) {
                setTemplateActionError(applied.length === 0
                    ? 'Unable to apply that template. Please try again.'
                    : `Could not apply it to ${failedDates.map(date => format(new Date(`${date}T12:00:00`), 'EEE d')).join(', ')}.`);
            }
            templateFeedbackIdRef.current += 1;
            setTemplateFeedback(applied.length > 0 ? {
                id: templateFeedbackIdRef.current,
                applications: applied,
                message: templateAppliedMessage(applied[0].templateName, [...appliedDates]),
                undoing: false,
                severity: 'success',
            } : {
                id: templateFeedbackIdRef.current,
                applications: [],
                message: 'Unable to apply that template. Please try again.',
                undoing: false,
                severity: 'error',
            });
        } finally {
            applyingTemplateRef.current = null;
            setApplyingTemplateId(null);
        }
    }, []);

    const handleTemplateDrop = useCallback(
        (templateId: string, date: string) => applyTemplateToDays(templateId, [date]),
        [applyTemplateToDays],
    );

    const undoTemplateApplication = useCallback(async () => {
        const feedback = templateFeedback;
        if (!feedback?.applications.length || feedback.undoing) return;

        setTemplateFeedback(previous => previous
            ? { ...previous, message: 'Undoing template application…', undoing: true }
            : previous);
        const undone = new Set<string>();
        try {
            for (const application of feedback.applications) {
                await onUndoDayTemplate(application);
                undone.add(application.date);
            }
            setDayCalendarEntries(current => current.filter(entry => !undone.has(entry.date)));
            setTemplateFeedback(null);
        } catch (error) {
            console.error('Failed to undo day template application:', error);
            setDayCalendarEntries(current => current.filter(entry => !undone.has(entry.date)));
            templateFeedbackIdRef.current += 1;
            setTemplateFeedback({
                id: templateFeedbackIdRef.current,
                applications: [],
                message: 'Could not undo that template application.',
                undoing: false,
                severity: 'error',
            });
        }
    }, [onUndoDayTemplate, templateFeedback]);

    const askMoveScope = useCallback((title: string) => new Promise<MoveScope | null>(resolve => {
        setMoveScopeRequest({ title, resolve });
    }), []);
    const chooseMoveScope = useCallback((scope: MoveScope | null) => {
        setMoveScopeRequest(current => {
            current?.resolve(scope);
            return null;
        });
    }, []);

    /**
     * Moves or stretches one shown date of an own event, asking first whether a repeating event's
     * change is for that date or all of them. Resolves false when nothing changed, so a drag can revert.
     */
    const moveCalendarEvent = useCallback(async (
        eventId: string, occurrenceKey: string, occurrence: TimeSpan, target: TimeSpan,
    ): Promise<boolean> => {
        const calendarEvent = events.find(event => event.id === eventId);
        if (!calendarEvent || calendarEvent.sourceId) return false;
        const scope = isRepeatingEvent(calendarEvent) ? await askMoveScope(calendarEvent.title) : 'occurrence';
        if (!scope) return false;
        const plan = planEventMove(calendarEvent, occurrence, target, scope);
        if (!plan) return false;
        try {
            if (plan.kind === 'event') await onUpdateEvent(calendarEvent.id, plan.input);
            else await onMoveEventOccurrence(calendarEvent.id, occurrenceKey, plan.move);
            return true;
        } catch (error) {
            console.error('Failed to move calendar event:', error);
            return false;
        }
    }, [askMoveScope, events, onMoveEventOccurrence, onUpdateEvent]);

    const moveExpandedCalendarItemToDate = useCallback(async (eventApi: EventApi, targetDate: Date) => {
        const eventType = eventApi.extendedProps.eventType;
        if (eventType === 'task') {
            const task = tasks.find(item => item.taskId === eventApi.id);
            if (!task?.scheduledPerformDateTime) return false;

            const scheduledPerformDateTime = taskDateTimeOnDate(task.scheduledPerformDateTime, targetDate);
            if (!scheduledPerformDateTime
                || taskDateKey(scheduledPerformDateTime) === taskDateKey(task.scheduledPerformDateTime)) {
                return false;
            }

            try {
                await onUpdateTask(task.taskId, { scheduledPerformDateTime });
                return true;
            } catch (error) {
                console.error('Failed to move calendar task:', error);
                return false;
            }
        }

        if (eventType !== 'calendarEvent') return false;

        const calendarEventId = eventApi.extendedProps.calendarEventId;
        const occurrenceKey = eventApi.extendedProps.calendarEventOccurrenceKey;
        const calendarEvent = typeof calendarEventId === 'string'
            ? events.find(event => event.id === calendarEventId)
            : undefined;
        if (!calendarEvent || calendarEvent.sourceId || typeof occurrenceKey !== 'string'
            || !eventApi.start || !eventApi.end) {
            return false;
        }

        const daysToMove = differenceInCalendarDays(targetDate, eventApi.start);
        if (daysToMove === 0) return false;

        return moveCalendarEvent(calendarEvent.id, occurrenceKey,
            { start: eventApi.start, end: eventApi.end },
            { start: addDays(eventApi.start, daysToMove), end: addDays(eventApi.end, daysToMove) });
    }, [events, moveCalendarEvent, onUpdateTask, tasks]);
    moveExpandedCalendarItemToDateRef.current = moveExpandedCalendarItemToDate;

    const handleExpandedCalendarDrop = useCallback((arg: DropArg) => {
        const draggedItemId = arg.draggedEl.dataset.calendarItemId;
        const draggedItemType = arg.draggedEl.dataset.calendarItemType;
        if (!draggedItemId || !draggedItemType) return;

        const draggedEvent = calendarRef.current?.getApi().getEvents().find(candidate =>
            candidate.id === draggedItemId && candidate.extendedProps.eventType === draggedItemType,
        );
        if (!draggedEvent) return;

        void moveExpandedCalendarItemToDateRef.current(draggedEvent, arg.date).then(moved => {
            if (moved) setMoreDayPopover(null);
        });
    }, []);

    const handleDayCellDidMount = useCallback((arg: DayCellMountArg) => {
        const contextMenu = (event: MouseEvent) => {
            let target = event.target instanceof Element
                ? event.target
                : event.target instanceof Node
                    ? event.target.parentElement
                    : null;
            while (target && target !== arg.el) {
                const itemContextMenu = eventContextMenuListenersRef.current.get(target as HTMLElement);
                if (itemContextMenu) {
                    itemContextMenu(event);
                    return;
                }
                target = target.parentElement;
            }

            event.preventDefault();
            event.stopPropagation();
            setDayContextMenu({
                date: format(arg.date, 'yyyy-MM-dd'),
                top: event.clientY,
                left: event.clientX,
            });
        };
        const dragOver = (event: DragEvent) => {
            const types = event.dataTransfer ? Array.from(event.dataTransfer.types) : [];
            const isTemplateDrag = types.includes(DAY_TEMPLATE_DRAG_TYPE);
            if (!isTemplateDrag) return;

            event.preventDefault();
            event.stopPropagation();
            if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
            arg.el.classList.add('calendar-template-drop-target');
        };
        const dragLeave = (event: DragEvent) => {
            if (!(event.relatedTarget instanceof Node) || !arg.el.contains(event.relatedTarget)) {
                arg.el.classList.remove('calendar-template-drop-target');
            }
        };
        const drop = (event: DragEvent) => {
            arg.el.classList.remove('calendar-template-drop-target');
            const templateId = event.dataTransfer?.getData(DAY_TEMPLATE_DRAG_TYPE);
            if (templateId) {
                event.preventDefault();
                event.stopPropagation();
                void handleTemplateDrop(templateId, format(arg.date, 'yyyy-MM-dd'));
            }
        };

        arg.el.addEventListener('dragover', dragOver, true);
        arg.el.addEventListener('dragleave', dragLeave, true);
        arg.el.addEventListener('drop', drop, true);
        arg.el.addEventListener('contextmenu', contextMenu, true);
        dayCellListenersRef.current.set(arg.el, { dragOver, dragLeave, drop, contextMenu });
    }, [handleTemplateDrop]);

    const handleDayCellWillUnmount = useCallback((arg: DayCellMountArg) => {
        const listeners = dayCellListenersRef.current.get(arg.el);
        if (!listeners) return;
        arg.el.removeEventListener('dragover', listeners.dragOver, true);
        arg.el.removeEventListener('dragleave', listeners.dragLeave, true);
        arg.el.removeEventListener('drop', listeners.drop, true);
        arg.el.removeEventListener('contextmenu', listeners.contextMenu, true);
        dayCellListenersRef.current.delete(arg.el);
    }, []);

    const openTaskEditor = useCallback((task: Task, anchorPosition?: { top: number; left: number }) => {
        taskCompletionMutationRef.current += 1;
        setSelectedTaskGroupDialogOpen(false);
        if (anchorPosition) setCalendarPopupAnchorPosition(anchorPosition);
        setSelectedTaskSnapshot(task);
        setTaskPriorityScopeRequest(null);
        setTaskPriorityScope(null);
        setTaskReminderScope('occurrence');
        setTaskCalendarScopeRequest(null);
        setTaskCalendarScope(null);
        setRecurrenceLoading(Boolean(task.taskSeriesId) && !task.optimisticRecurrence);
        if (task.optimisticRecurrence) {
            recurrenceDraftRef.current = task.optimisticRecurrence;
            recurrenceOriginalDraftRef.current = task.optimisticRecurrence;
            setRecurrenceDraft(task.optimisticRecurrence);
        } else if (!task.taskSeriesId) {
            const emptyDraft = defaultTaskRecurrence();
            recurrenceDraftRef.current = emptyDraft;
            recurrenceOriginalDraftRef.current = emptyDraft;
            setRecurrenceDraft(emptyDraft);
        }
        setTaskDraft({
            name: task.name,
            description: task.description ?? '',
            importance: task.importance,
            scheduledPerformDateTime: task.scheduledPerformDateTime,
            reminderMinutesBefore: task.reminderMinutesBefore,
            tag: task.tag ?? '',
            completed: task.completed,
        });
        setTaskSaveError(null);
        setTaskDeleteError(null);
        setSelectedTaskId(task.taskId);
        setTaskDialogOpen(true);
    }, []);

    const openCalendarEventEditor = useCallback((eventId: string, occurrenceKey: string, anchorPosition?: { top: number; left: number }) => {
        if (anchorPosition) setCalendarPopupAnchorPosition(anchorPosition);
        setSelectedEventSelection({ eventId, occurrenceKey });
        setSelectedEventDialogOpen(true);
    }, []);

    const openCalendarDeleteConfirmation = useCallback((target: CalendarItemTarget, scope: 'occurrence' | 'future' | 'series') => {
        setCalendarDeleteTarget(target);
        setCalendarDeleteScope(scope);
        setCalendarDeleteError(null);
        setCalendarDeleteConfirmationOpen(true);
    }, []);

    const requestCalendarItemDelete = useCallback((target: CalendarItemTarget) => {
        if (target.eventType === 'task') {
            const task = tasks.find(item => item.taskId === target.taskId);
            if (!task || task.optimisticRecurrence) return;
            if (task.taskSeriesId) {
                setCalendarDeleteScopeTarget(target);
            } else {
                openCalendarDeleteConfirmation(target, 'series');
            }
            return;
        }

        const event = events.find(item => item.id === target.eventId);
        if (!event) return;
        if (event.sourceId) return;
        if ((event.recurrenceFrequency ?? 'NONE') !== 'NONE') {
            setCalendarDeleteScopeTarget(target);
        } else {
            openCalendarDeleteConfirmation(target, 'series');
        }
    }, [events, openCalendarDeleteConfirmation, tasks]);

    const openCalendarItemEditor = useCallback((target: CalendarItemTarget) => {
        setCalendarItemContextMenu(null);
        if (target.eventType === 'task') {
            const task = tasks.find(item => item.taskId === target.taskId);
            if (task) openTaskEditor(task, { top: target.top, left: target.left });
            return;
        }

        if (!events.some(event => event.id === target.eventId)) return;
        openCalendarEventEditor(target.eventId, target.occurrenceKey, { top: target.top, left: target.left });
    }, [events, openCalendarEventEditor, openTaskEditor, tasks]);

    const handleCalendarItemContextDelete = useCallback(() => {
        const target = calendarItemContextMenu;
        if (!target) return;
        setCalendarItemContextMenu(null);
        requestCalendarItemDelete(target);
    }, [calendarItemContextMenu, requestCalendarItemDelete]);

    const chooseCalendarDeleteScope = useCallback((scope: 'occurrence' | 'future' | 'series') => {
        const target = calendarDeleteScopeTarget;
        if (!target) return;
        setCalendarDeleteScopeTarget(null);
        openCalendarDeleteConfirmation(target, scope);
    }, [calendarDeleteScopeTarget, openCalendarDeleteConfirmation]);

    const closeCalendarDeleteConfirmation = useCallback(() => {
        if (calendarDeleting) return;
        setCalendarDeleteConfirmationOpen(false);
        setCalendarDeleteTarget(null);
        setCalendarDeleteScope(null);
        setCalendarDeleteError(null);
    }, [calendarDeleting]);

    const handleCalendarDelete = useCallback(async () => {
        const target = calendarDeleteTarget;
        const scope = calendarDeleteScope;
        if (!target || !scope || calendarDeleting) return;

        setCalendarDeleting(true);
        setCalendarDeleteError(null);
        try {
            if (target.eventType === 'task') {
                if (scope === 'occurrence') await onDeleteTaskOccurrence(target.taskId);
                else if (scope === 'future') await onDeleteTaskFutureOccurrences(target.taskId);
                else await onDeleteTask(target.taskId);
            } else if (scope === 'occurrence') {
                await onDeleteEventOccurrence(target.eventId, target.occurrenceKey);
            } else if (scope === 'future') {
                await onDeleteEventFutureOccurrences(target.eventId, target.occurrenceKey);
            } else {
                await onDeleteEvent(target.eventId);
            }
            setCalendarDeleteConfirmationOpen(false);
            setCalendarDeleteTarget(null);
            setCalendarDeleteScope(null);
        } catch (error) {
            console.error('Failed to delete calendar item:', error);
            setCalendarDeleteError('Failed to delete. Please try again.');
        } finally {
            setCalendarDeleting(false);
        }
    }, [calendarDeleteScope, calendarDeleteTarget, calendarDeleting, onDeleteEvent, onDeleteEventOccurrence, onDeleteEventFutureOccurrences, onDeleteTask, onDeleteTaskOccurrence, onDeleteTaskFutureOccurrences]);

    const calendarDeleteTask = calendarDeleteTarget?.eventType === 'task'
        ? tasks.find(task => task.taskId === calendarDeleteTarget.taskId) ?? null
        : null;
    const calendarDeleteEvent = calendarDeleteTarget?.eventType === 'calendarEvent'
        ? events.find(event => event.id === calendarDeleteTarget.eventId) ?? null
        : null;
    const calendarDeleteScopeIsRecurring = calendarDeleteScopeTarget?.eventType === 'task'
        ? Boolean(tasks.find(task => task.taskId === calendarDeleteScopeTarget.taskId)?.taskSeriesId)
        : calendarDeleteScopeTarget?.eventType === 'calendarEvent'
            ? (events.find(event => event.id === calendarDeleteScopeTarget.eventId)?.recurrenceFrequency ?? 'NONE') !== 'NONE'
            : false;

    const handleEventClick = useCallback((arg: EventClickArg) => {
        if (arg.event.extendedProps.eventType === 'taskGroup') {
            setCalendarPopupAnchorPosition({ top: arg.jsEvent.clientY, left: arg.jsEvent.clientX });
            const groupId = arg.event.extendedProps.groupId;
            if (typeof groupId === 'string') {
                setSelectedTaskGroupId(groupId);
                setSelectedTaskGroupDate(arg.event.startStr.slice(0, 10));
            }
            setSelectedTaskGroupDialogOpen(true);
            return;
        }
        if (arg.event.extendedProps.eventType === 'calendarEvent') {
            const calendarEventId = arg.event.extendedProps.calendarEventId;
            const occurrenceKey = arg.event.extendedProps.calendarEventOccurrenceKey;
            if (typeof occurrenceKey !== 'string') return;
            openCalendarEventEditor(
                typeof calendarEventId === 'string' ? calendarEventId : arg.event.id,
                occurrenceKey,
                { top: arg.jsEvent.clientY, left: arg.jsEvent.clientX },
            );
            return;
        }
        if (arg.event.extendedProps.eventType === 'stat') {
            setCalendarPopupAnchorPosition({ top: arg.jsEvent.clientY, left: arg.jsEvent.clientX });
            setEditingDate(arg.event.extendedProps.date ?? arg.event.startStr);
            setActiveTab('stats');
            setEditingDialogOpen(true);
            return;
        }

        const task = tasks.find(item => item.taskId === arg.event.id);
        if (!task) return;

        openTaskEditor(task, { top: arg.jsEvent.clientY, left: arg.jsEvent.clientX });
    }, [openCalendarEventEditor, openTaskEditor, tasks]);

    const handleEventDrop = useCallback((arg: EventDropArg) => {
        const eventType = arg.event.extendedProps.eventType;
        if (eventType === 'task') {
            const task = tasks.find(item => item.taskId === arg.event.id);
            if (!task?.scheduledPerformDateTime || !arg.event.start) {
                arg.revert();
                return;
            }

            const scheduledPerformDateTime = taskDateTimeOnDate(task.scheduledPerformDateTime, arg.event.start);
            if (!scheduledPerformDateTime
                || taskDateKey(scheduledPerformDateTime) === taskDateKey(task.scheduledPerformDateTime)) {
                arg.revert();
                return;
            }

            void onUpdateTask(task.taskId, { scheduledPerformDateTime })
                .catch(error => {
                    console.error('Failed to move calendar task:', error);
                    arg.revert();
                });
            return;
        }

        if (eventType !== 'calendarEvent') {
            arg.revert();
            return;
        }

        const calendarEventId = arg.event.extendedProps.calendarEventId;
        const occurrenceKey = arg.event.extendedProps.calendarEventOccurrenceKey;
        const calendarEvent = typeof calendarEventId === 'string'
            ? events.find(event => event.id === calendarEventId)
            : undefined;
        if (!calendarEvent || calendarEvent.sourceId || typeof occurrenceKey !== 'string'
            || !arg.oldEvent.start || !arg.event.start
            || format(arg.oldEvent.start, 'yyyy-MM-dd') === format(arg.event.start, 'yyyy-MM-dd')) {
            arg.revert();
            return;
        }

        if (!arg.oldEvent.end || !arg.event.end) {
            arg.revert();
            return;
        }
        const occurrence = { start: arg.oldEvent.start, end: arg.oldEvent.end };
        const target = { start: arg.event.start, end: arg.event.end };
        void moveCalendarEvent(calendarEvent.id, occurrenceKey, occurrence, target).then(moved => {
            if (!moved) arg.revert();
        });
    }, [events, moveCalendarEvent, onUpdateTask, tasks]);

    const handleDatesSet = useCallback((arg: DatesSetArg) => {
        const nextIsWeekView = arg.view.type === 'dayGridWeek';
        setIsWeekView(previous => previous === nextIsWeekView ? previous : nextIsWeekView);
        setCalendarTitle(previous => previous === arg.view.title ? previous : arg.view.title);
        const today = startOfDay(new Date());
        const containsToday = today >= arg.view.currentStart && today < arg.view.currentEnd;
        setTodayInView(previous => previous === containsToday ? previous : containsToday);
        setCalendarRange(previous => previous.start.getTime() === arg.start.getTime()
            && previous.end.getTime() === arg.end.getTime()
            ? previous
            : { start: arg.start, end: arg.end });
    }, []);

    const [planning, setPlanning] = useState(false);
    // The planner follows the calendar's week, so it can only show once the calendar is in Week view.
    const planningWeek = planning && isWeekView ? calendarRange.start : null;
    // Weeks already over cannot be planned; the server refuses them too.
    const canPlanWeek = calendarRange.end > startOfDay(new Date());
    const closeWeekPlanner = useCallback(() => {
        setPlanning(false);
        // FullCalendar was hidden while planning and has to measure itself again.
        requestAnimationFrame(() => calendarRef.current?.getApi().updateSize());
    }, []);
    const openWeekPlanner = useCallback(() => {
        const api = calendarRef.current?.getApi();
        if (!api) return;
        if (api.view.type !== 'dayGridWeek') {
            // From Month view, plan this week, or the month's first week when the month is still ahead.
            const thisWeek = startOfWeek(new Date());
            const monthWeek = startOfWeek(api.view.currentStart);
            api.changeView('dayGridWeek', monthWeek > thisWeek ? monthWeek : thisWeek);
        }
        setPlanning(true);
    }, []);
    const changePlanningWeek = useCallback((weekStart: Date) => {
        calendarRef.current?.getApi().gotoDate(weekStart);
    }, []);
    const saveWeekPlan = useCallback(async (weekStartDate: string, itemsByStat: Record<string, { at: string; durationMinutes: number }[]>) => {
        await statService.replaceWeekPlan(weekStartDate, itemsByStat);
        closeWeekPlanner();
        Promise.resolve(onRefreshTasks?.()).catch(error => console.error('Failed to refresh tasks after planning:', error));
    }, [closeWeekPlanner, onRefreshTasks]);

    const openPlannerItem = useCallback((item: CalendarItem, anchor: { top: number; left: number }) => {
        const props = item.extendedProps;
        if (props?.eventType === 'calendarEvent') {
            if (props.calendarEventId && props.calendarEventOccurrenceKey) {
                openCalendarEventEditor(props.calendarEventId, props.calendarEventOccurrenceKey, anchor);
            }
            return;
        }
        const task = props?.eventType === 'task' ? tasks.find(candidate => candidate.taskId === item.id) : undefined;
        if (task) openTaskEditor(task, anchor);
    }, [openCalendarEventEditor, openTaskEditor, tasks]);
    const movePlannerItem = useCallback(async (item: CalendarItem, target: TimeSpan) => {
        const props = item.extendedProps;
        if (!props?.calendarEventId || !props.calendarEventOccurrenceKey) return;
        const start = new Date(item.start as string | Date);
        const end = item.end ? new Date(item.end as string | Date) : start;
        await moveCalendarEvent(props.calendarEventId, props.calendarEventOccurrenceKey, { start, end }, target);
    }, [moveCalendarEvent]);
    const startEventAt = useCallback((span: TimeSpan, anchor: { top: number; left: number }) => {
        const endsAtMidnight = !isSameDayDate(span.start, span.end);
        setEditingDate(format(span.start, 'yyyy-MM-dd'));
        setCreationSpan({ start: format(span.start, 'HH:mm'), end: endsAtMidnight ? '23:59' : format(span.end, 'HH:mm') });
        setCalendarPopupAnchorPosition(anchor);
        setActiveTab('event');
        setCreationName('');
        setEditingDialogOpen(true);
    }, []);
    const shownWeekDays = useMemo(
        () => (isWeekView ? weekDays(calendarRange.start).map(day => format(day, 'yyyy-MM-dd')) : undefined),
        [calendarRange.start, isWeekView],
    );

    const handleSelectTimeframe = useCallback((view: CalendarTimeframe) => {
        if (view === 'day') {
            if (!onOpenDayView) return;
            const today = new Date();
            const shownDate = today >= calendarRange.start && today < calendarRange.end
                ? today
                : calendarRef.current?.getApi().view.currentStart ?? today;
            onOpenDayView(format(shownDate, 'yyyy-MM-dd'));
            return;
        }
        calendarRef.current?.getApi().changeView(view === 'week' ? 'dayGridWeek' : 'dayGridMonth');
    }, [calendarRange.end, calendarRange.start, onOpenDayView]);

    const handleMoreLinkDidMount = useCallback((arg: MoreLinkMountArg) => {
        const interceptMoreLinkClick = (mouseEvent: MouseEvent) => {
            mouseEvent.preventDefault();
            mouseEvent.stopImmediatePropagation();

            const dayCell = arg.el.closest<HTMLElement>('.fc-daygrid-day');
            const date = dayCell?.dataset.date;
            if (!dayCell || !date) return;
            const viewportElement = dayCell.closest<HTMLElement>('.fc-scroller');
            if (!viewportElement) return;
            const dayStart = new Date(`${date}T00:00:00`);
            const nextDayStart = addDays(dayStart, 1);
            const cellRect = dayCell.getBoundingClientRect();
            const eventsForDay = (calendarRef.current?.getApi().getEvents() ?? [])
                .filter(event => {
                    if (!event.start) return false;
                    const eventEnd = event.end ?? event.start;
                    const isZeroDuration = eventEnd.getTime() === event.start.getTime();
                    return event.start < nextDayStart
                        && (isZeroDuration ? event.start >= dayStart : eventEnd > dayStart);
                })
                .sort((first, second) => {
                    const typeOrder = Number(first.extendedProps.eventTypeOrder ?? 0)
                        - Number(second.extendedProps.eventTypeOrder ?? 0);
                    if (typeOrder !== 0) return typeOrder;
                    const startOrder = (first.start?.getTime() ?? 0) - (second.start?.getTime() ?? 0);
                    if (startOrder !== 0) return startOrder;
                    return first.title.localeCompare(second.title);
                });

            setMoreDayPopover({
                date,
                anchorElement: dayCell,
                viewportElement,
                anchorPosition: {
                    top: cellRect.top,
                    left: cellRect.left,
                },
                width: Math.min(cellRect.width, Math.max(0, window.innerWidth - 24)),
                events: eventsForDay,
            });
            setCompletedDayTasksExpanded(false);
        };

        arg.el.addEventListener('click', interceptMoreLinkClick, true);
        moreLinkClickListenersRef.current.set(arg.el, interceptMoreLinkClick);
    }, []);

    const handleMoreLinkWillUnmount = useCallback((arg: MoreLinkMountArg) => {
        const listener = moreLinkClickListenersRef.current.get(arg.el);
        if (!listener) return;
        arg.el.removeEventListener('click', listener, true);
        moreLinkClickListenersRef.current.delete(arg.el);
    }, []);

    const handleMoreDayEventClick = useCallback((eventApi: EventApi, mouseEvent: React.MouseEvent) => {
        setMoreDayPopover(null);
        const anchorPosition = { top: mouseEvent.clientY, left: mouseEvent.clientX };
        const eventType = eventApi.extendedProps.eventType;
        if (eventType === 'taskGroup') {
            setCalendarPopupAnchorPosition(anchorPosition);
            const groupId = eventApi.extendedProps.groupId;
            if (typeof groupId === 'string') {
                setSelectedTaskGroupId(groupId);
                setSelectedTaskGroupDate(eventApi.startStr.slice(0, 10));
            }
            setSelectedTaskGroupDialogOpen(true);
            return;
        }
        if (eventType === 'calendarEvent') {
            const occurrenceKey = eventApi.extendedProps.calendarEventOccurrenceKey;
            if (typeof occurrenceKey !== 'string') return;
            const eventId = eventApi.extendedProps.calendarEventId;
            openCalendarEventEditor(
                typeof eventId === 'string' ? eventId : eventApi.id,
                occurrenceKey,
                anchorPosition,
            );
            return;
        }
        if (eventType === 'stat') {
            setCalendarPopupAnchorPosition(anchorPosition);
            setEditingDate(eventApi.extendedProps.date ?? eventApi.startStr);
            setActiveTab('stats');
            setEditingDialogOpen(true);
            return;
        }

        const task = tasks.find(item => item.taskId === eventApi.id);
        if (task) openTaskEditor(task, anchorPosition);
    }, [openCalendarEventEditor, openTaskEditor, tasks]);

    const handleMoreDayEventContextMenu = useCallback((eventApi: EventApi, mouseEvent: React.MouseEvent) => {
        const eventType = eventApi.extendedProps.eventType;
        if (eventType !== 'task' && eventType !== 'calendarEvent') return;

        mouseEvent.preventDefault();
        mouseEvent.stopPropagation();
        setMoreDayPopover(null);
        if (eventType === 'task') {
            setCalendarItemContextMenu({
                eventType,
                taskId: eventApi.id,
                top: mouseEvent.clientY,
                left: mouseEvent.clientX,
            });
            return;
        }

        const eventId = eventApi.extendedProps.calendarEventId;
        const occurrenceKey = eventApi.extendedProps.calendarEventOccurrenceKey;
        if (typeof eventId !== 'string' || typeof occurrenceKey !== 'string') return;
        setCalendarItemContextMenu({
            eventType,
            eventId,
            occurrenceKey,
            top: mouseEvent.clientY,
            left: mouseEvent.clientX,
        });
    }, []);

    const togglePriority = (priority: number) => {
        updateDisplayPreferencesFromCurrentView(current => ({
            priorityFilters: current.priorityFilters.includes(priority)
                ? current.priorityFilters.filter(value => value !== priority)
                : [...current.priorityFilters, priority],
        }));
    };

    const toggleStat = (statId: string) => {
        updateDisplayPreferencesFromCurrentView(current => {
            const selected = current.selectedStatIds ?? availableStatDefinitions.map(definition => definition.id);
            return {
                selectedStatIds: selected.includes(statId)
                    ? selected.filter(id => id !== statId)
                    : [...selected, statId],
            };
        });
    };

    const handleTaskSubmit = useCallback(async (taskToCreate: TaskToCreate) => {
        setEditingDialogOpen(false);
        setTaskCreationError(null);
        try {
            await onCreateTask(taskToCreate);
        } catch (error) {
            console.error('Failed to create calendar task:', error);
            setTaskCreationError('Could not add the task. Please try again.');
        }
    }, [onCreateTask]);

    const closeTaskDialog = useCallback(() => {
        taskCompletionMutationRef.current += 1;
        setTaskDialogOpen(false);
        setTaskPriorityScopeRequest(null);
        setTaskPriorityScope(null);
        setTaskReminderScope('occurrence');
        setTaskCalendarScopeRequest(null);
        setTaskCalendarScope(null);
        setTaskDeleteConfirmationOpen(false);
        setTaskDeleteMenuAnchor(null);
        setTaskDeleteScope(null);
        setSelectedTaskId(null);
        setSelectedTaskSnapshot(null);
        setTaskDraft(null);
        setTaskSaving(false);
        setTaskDeleting(false);
        setTaskDeleteError(null);
    }, []);

    const openTaskDeleteConfirmation = useCallback((scope: 'occurrence' | 'future' | 'series', anchor?: HTMLElement | null) => {
        const bounds = anchor?.getBoundingClientRect();
        setTaskDeleteAnchorPosition(bounds ? { top: bounds.bottom, left: bounds.left } : null);
        setTaskDeleteScope(scope);
        setTaskDeleteConfirmationOpen(true);
    }, []);

    const handleTaskPriorityChipClick = (event: React.MouseEvent<HTMLElement>, importance: number) => {
        if (!selectedTask?.taskSeriesId) {
            setTaskDraft(previous => previous ? { ...previous, importance } : previous);
            return;
        }
        setTaskPriorityScopeRequest({ anchorEl: event.currentTarget, importance });
    };

    const chooseTaskPriorityScope = (scope: 'occurrence' | 'series') => {
        const request = taskPriorityScopeRequest;
        setTaskPriorityScopeRequest(null);
        if (!request) return;
        setTaskDraft(previous => previous ? { ...previous, importance: request.importance } : previous);
        setTaskPriorityScope(scope);
    };

    const chooseTaskCalendarScope = (scope: 'occurrence' | 'series') => {
        const request = taskCalendarScopeRequest;
        setTaskCalendarScopeRequest(null);
        if (!request) return;
        setTaskDraft(previous => previous ? { ...previous, calendarId: request.calendarId } : previous);
        setTaskCalendarScope(scope);
    };

    const handleTaskDelete = useCallback(async () => {
        if (!selectedTask || taskDeleting || !taskDeleteScope) return;

        setTaskDeleting(true);
        setTaskDeleteError(null);
        try {
            if (taskDeleteScope === 'occurrence') {
                await onDeleteTaskOccurrence(selectedTask.taskId);
            } else if (taskDeleteScope === 'future') {
                await onDeleteTaskFutureOccurrences(selectedTask.taskId);
            } else {
                await onDeleteTask(selectedTask.taskId);
            }
            setTaskDeleteConfirmationOpen(false);
            closeTaskDialog();
        } catch (error) {
            console.error('Failed to delete task from month calendar:', error);
            setTaskDeleteError('Failed to delete the task. Please try again.');
        } finally {
            setTaskDeleting(false);
        }
    }, [closeTaskDialog, onDeleteTask, onDeleteTaskOccurrence, onDeleteTaskFutureOccurrences, selectedTask, taskDeleteScope, taskDeleting]);

    const handleTaskDateChange = useCallback((newDate: Date | null) => {
        if (!newDate) {
            setTaskDraft(prev => prev
                ? { ...prev, scheduledPerformDateTime: '', reminderMinutesBefore: null }
                : prev);
            return;
        }
        const pad = (n: number) => String(n).padStart(2, '0');
        const iso = `${newDate.getFullYear()}-${pad(newDate.getMonth() + 1)}-${pad(newDate.getDate())}T${pad(newDate.getHours())}:${pad(newDate.getMinutes())}:00`;
        setTaskDraft(prev => prev ? { ...prev, scheduledPerformDateTime: iso } : prev);
    }, []);

    const handleTaskRecurrenceChange = (nextDraft: TaskRecurrenceDraft) => {
        if (!selectedTask || selectedTask.parentId) return;
        recurrenceDraftDirtyRef.current = true;
        recurrenceDraftRef.current = nextDraft;
        setRecurrenceDraft(nextDraft);
        setRecurrenceError(null);
    };

    const handleTaskCompletionChange = (completed: boolean) => {
        if (!selectedTask || Boolean(taskDraft?.completed) === completed) return;
        const previousCompleted = Boolean(taskDraft?.completed);
        const mutationId = ++taskCompletionMutationRef.current;
        setTaskDraft(previous => previous ? { ...previous, completed } : previous);
        setTaskSaveError(null);
        void onUpdateTask(selectedTask.taskId, { completed }).catch(error => {
            console.error('Failed to update task completion from month calendar:', error);
            if (taskCompletionMutationRef.current !== mutationId) return;
            setTaskDraft(previous => previous ? { ...previous, completed: previousCompleted } : previous);
            setTaskSaveError('Failed to update task completion. Please try again.');
        });
    };

    const saveTaskRecurrence = useCallback(async (
        taskId: string,
        draft: TaskRecurrenceDraft,
        scheduledPerformDateTime: string,
    ) => {
        const currentSeries = taskSeriesRef.current;
        if (draft.recurrenceFrequency === 'NONE') {
            if (!currentSeries?.active) return;
            await taskService.stopTaskSeries(currentSeries.seriesId);
            taskSeriesRef.current = { ...currentSeries, active: false };
            recurrenceOriginalDraftRef.current = defaultTaskRecurrence();
            return;
        }

        if (!scheduledPerformDateTime) {
            throw new Error('A recurring task needs a scheduled date and time.');
        }

        const savedSeries = currentSeries
            ? await taskService.updateTaskSeries(currentSeries.seriesId, draft, true)
            : await taskService.startTaskRecurrence(taskId, draft);
        taskSeriesRef.current = savedSeries;
        recurrenceOriginalDraftRef.current = draft;
    }, []);

    const handleTaskSave = useCallback(async () => {
        if (!selectedTask || !taskDraft) return;

        const recurrenceToSave = recurrenceDraftRef.current;
        const updatePriorityForSeries = taskPriorityScope === 'series' && Boolean(selectedTask.taskSeriesId);
        const recurrenceChanged = !recurrenceDraftsEqual(
            recurrenceToSave,
            recurrenceOriginalDraftRef.current,
        );
        if (recurrenceChanged
            && recurrenceToSave.recurrenceFrequency !== 'NONE'
            && !taskDraft.scheduledPerformDateTime) {
            setRecurrenceError('A recurring task needs a scheduled date and time.');
            return;
        }

        setTaskSaving(true);
        setTaskSaveError(null);
        try {
            await onUpdateTask(selectedTask.taskId, {
                name: taskDraft.name ?? '',
                description: taskDraft.description ?? '',
                importance: updatePriorityForSeries
                    ? selectedTask.importance
                    : taskDraft.importance ?? selectedTask.importance,
                scheduledPerformDateTime: taskDraft.scheduledPerformDateTime ?? selectedTask.scheduledPerformDateTime,
                completed: taskDraft.completed ?? selectedTask.completed,
                reminderMinutesBefore: taskDraft.reminderMinutesBefore ?? null,
                calendarId: taskDraft.calendarId ?? selectedTask.calendarId,
                calendarScope: taskCalendarScope ?? undefined,
            });
            if (recurrenceChanged) {
                await saveTaskRecurrence(
                    selectedTask.taskId,
                    recurrenceToSave,
                    taskDraft.scheduledPerformDateTime ?? '',
                );
            }
            const reminder = taskDraft.reminderMinutesBefore ?? null;
            if (taskReminderScope === 'all' && selectedTask.taskSeriesId
                && reminder !== (selectedTask.reminderMinutesBefore ?? null)) {
                await taskService.updateTaskSeriesReminder(selectedTask.taskSeriesId, reminder);
            }
            if (updatePriorityForSeries && selectedTask.taskSeriesId) {
                taskSeriesRef.current = await taskService.updateTaskSeriesImportance(
                    selectedTask.taskSeriesId,
                    taskDraft.importance ?? selectedTask.importance,
                );
            }
            closeTaskDialog();
            await onRefreshTasks?.();
        } catch (error) {
            console.error('Failed to update task from month calendar:', error);
            setTaskSaveError('Failed to save task changes. Please try again.');
        } finally {
            setTaskSaving(false);
        }
    }, [closeTaskDialog, onRefreshTasks, onUpdateTask, saveTaskRecurrence, selectedTask, taskDraft, taskPriorityScope, taskReminderScope, taskCalendarScope]);

    const completedDayTaskEvents = moreDayPopover?.events.filter(eventApi =>
        eventApi.extendedProps.eventType === 'task' && eventApi.extendedProps.completed === true,
    ) ?? [];
    const visibleMoreDayEvents = moreDayPopover?.events.filter(eventApi =>
        eventApi.extendedProps.eventType !== 'task' || eventApi.extendedProps.completed !== true,
    ) ?? [];
    const renderMoreDayEvent = (eventApi: EventApi, index: number) => {
        const eventType = eventApi.extendedProps.eventType;
        const isTaskEntity = eventType === 'task' || eventType === 'taskGroup';
        const isTimedEntry = eventType === 'calendarEvent' || eventType === 'task';
        const completed = eventApi.extendedProps.completed === true;
        const isTask = eventType === 'task';
        const calendarEventId = eventApi.extendedProps.calendarEventId;
        const isDraggable = isTask || (eventType === 'calendarEvent'
            && typeof calendarEventId === 'string'
            && !events.find(event => event.id === calendarEventId)?.sourceId);
        const isCancelled = eventApi.classNames.includes('calendar-cancelled-event');
        const isTentative = eventApi.classNames.includes('calendar-tentative-event');
        const plannedKind = eventApi.extendedProps.plannedKind as PlannedTimeKind | null | undefined;
        const plannedStyle = plannedKind && !isCancelled
            ? {
                ...plannedTimeBorder(plannedKind, theme, eventApi.extendedProps.chunkColor as string | null),
                background: plannedTimeFill(plannedKind, theme),
            }
            : {};
        const taskColorClass = eventApi.classNames.find(className => className.startsWith('calendar-task-color-'));
        const taskColor = taskColorClass
            ? calendarColorHex(taskColorClass.replace('calendar-task-color-', ''), theme.palette.primary.main)
            : eventApi.borderColor;
        const calendarFillClass = eventApi.classNames.find(className => className.startsWith('calendar-event-fill-'));
        const calendarFillColor = calendarFillClass
            ? calendarColorHex(calendarFillClass.replace('calendar-event-fill-', ''), theme.palette.primary.main)
            : null;
        const eventTextColor = isCancelled
            ? theme.palette.text.secondary
            : calendarFillColor
                ? calendarEventTextColor(calendarFillColor)
                : theme.palette.text.primary;
        const eventStartsOnDate = eventApi.start
            ? format(eventApi.start, 'yyyy-MM-dd') === moreDayPopover?.date
            : false;

        return (
            <Box
                key={`${eventApi.id}-${index}`}
                component="button"
                type="button"
                data-calendar-draggable-item={isDraggable ? 'true' : undefined}
                data-calendar-item-id={isDraggable ? eventApi.id : undefined}
                data-calendar-item-type={isDraggable ? eventType : undefined}
                data-calendar-item-title={isDraggable ? eventApi.title || 'Calendar item' : undefined}
                onClick={mouseEvent => handleMoreDayEventClick(eventApi, mouseEvent)}
                onContextMenu={mouseEvent => handleMoreDayEventContextMenu(eventApi, mouseEvent)}
                className={eventApi.classNames.join(' ')}
                sx={{
                    alignItems: 'center',
                    backgroundColor: eventApi.backgroundColor || 'transparent',
                    border: `1px ${isCancelled ? 'dotted' : isTentative ? 'dashed' : 'solid'} ${isTask ? theme.palette.divider : eventApi.borderColor || theme.palette.divider}`,
                    borderLeft: isTask ? `3px solid ${taskColor}` : undefined,
                    borderRadius: isTask ? '0 6px 6px 0' : 1.5,
                    color: eventTextColor,
                    cursor: isDraggable ? 'grab' : 'pointer',
                    display: 'flex',
                    font: 'inherit',
                    gap: 0.5,
                    justifyContent: 'flex-start',
                    margin: '2px',
                    minWidth: 0,
                    overflow: 'hidden',
                    padding: '4px 8px',
                    textAlign: 'left',
                    textDecoration: isCancelled ? 'line-through' : 'none',
                    opacity: isCancelled ? 0.75 : undefined,
                    whiteSpace: 'nowrap',
                    width: 'calc(100% - 4px)',
                    '&:hover': { filter: theme.palette.mode === 'dark' ? 'brightness(1.12)' : 'brightness(0.96)' },
                    '&:active': isDraggable ? { cursor: 'grabbing' } : undefined,
                    '&:focus-visible': { outline: `2px solid ${theme.palette.primary.main}` },
                    ...plannedStyle,
                }}
            >
                {isTaskEntity && completed && (
                    <CheckIcon aria-label="Completed" sx={{ color: theme.palette.success.main, flexShrink: 0, fontSize: '1rem' }} />
                )}
                {plannedKind === 'focus' && (
                    <CenterFocusStrongIcon aria-label="Planned focus" sx={{ color: theme.palette.text.secondary, flexShrink: 0, fontSize: '0.95rem' }} />
                )}
                <Box component="span" sx={{ flex: '1 1 auto', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {eventApi.title || 'Untitled'}
                </Box>
                {isTimedEntry && !eventApi.allDay && eventApi.start && eventStartsOnDate && (
                    <Box component="span" sx={{ flex: '0 0 auto', fontSize: '0.72rem', fontWeight: 700, ml: 'auto', pl: 0.5 }}>
                        {calendarEventTimeLabel(eventApi.start)}
                    </Box>
                )}
            </Box>
        );
    };

    return (
        <>
            {/* Portal outside the scroller, but keep the expansion within its body below the header. */}
            {moreDayPopover && createPortal(
                    <Box
                        ref={moreDayPopoverRef}
                        role="dialog"
                        aria-label={`Events for ${format(new Date(`${moreDayPopover.date}T12:00:00`), 'MMMM d, yyyy')}`}
                        tabIndex={-1}
                        style={{
                            position: 'fixed',
                            top: moreDayPopover.anchorPosition.top,
                            left: moreDayPopover.anchorPosition.left,
                        }}
                        sx={{
                            boxSizing: 'border-box',
                            fontSize: 'var(--fc-small-font-size, 0.85em)',
                            display: 'flex',
                            flexDirection: 'column',
                            width: moreDayPopover.width,
                            minHeight: 0,
                            maxWidth: 'calc(100vw - 24px)',
                            maxHeight: 'min(calc(100vh - 24px), 680px)',
                            overflow: 'hidden',
                            border: `2px solid ${theme.palette.primary.main}`,
                            borderRadius: 0,
                            backgroundColor: theme.palette.background.default,
                            backgroundImage: theme.palette.mode === 'dark'
                                ? 'linear-gradient(rgba(255, 255, 255, 0.03), rgba(255, 255, 255, 0.03))'
                                : 'linear-gradient(rgba(0, 0, 0, 0.02), rgba(0, 0, 0, 0.02))',
                            animation: `${expandDayReveal} 220ms ease-out both`,
                            zIndex: theme.zIndex.modal,
                            '@media (prefers-reduced-motion: reduce)': {
                                animation: 'none',
                            },
                        }}
                    >
                        <Box sx={{
                            position: 'absolute',
                            top: 2,
                            left: 4,
                            right: 4,
                            height: 36,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            zIndex: 1,
                        }}>
                            <IconButton
                                aria-label="Close day events"
                                size="small"
                                onClick={() => setMoreDayPopover(null)}
                                sx={{ color: 'text.secondary' }}
                            >
                                <CloseRoundedIcon fontSize="small" />
                            </IconButton>
                            <Box
                                component="span"
                                sx={{
                                    alignItems: 'center',
                                    display: 'inline-flex',
                                    height: 24,
                                    lineHeight: 1,
                                    minWidth: 0,
                                    overflow: 'hidden',
                                    padding: '0 4px',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                    color: theme.palette.text.primary,
                                    fontWeight: moreDayPopover.date === format(new Date(), 'yyyy-MM-dd')
                                        ? isWeekView ? 600 : 800
                                        : undefined,
                                }}
                            >
                                {format(new Date(`${moreDayPopover.date}T12:00:00`), 'd')}
                            </Box>
                        </Box>
                        <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', px: 0.5, pt: 5.5, pb: 0.5 }}>
                            <Stack spacing={0}>
                                {visibleMoreDayEvents.map(renderMoreDayEvent)}
                                {completedDayTaskEvents.length > 0 && (
                                    <>
                                        <Button
                                            fullWidth
                                            size="small"
                                            aria-expanded={completedDayTasksExpanded}
                                            onClick={() => setCompletedDayTasksExpanded(expanded => !expanded)}
                                            startIcon={completedDayTasksExpanded
                                                ? <ExpandLessRoundedIcon />
                                                : <ExpandMoreRoundedIcon />}
                                            sx={{
                                                justifyContent: 'flex-start',
                                                minHeight: 32,
                                                px: 1,
                                                py: 0.5,
                                                borderRadius: 0,
                                                color: 'text.secondary',
                                                font: 'inherit',
                                                textTransform: 'none',
                                                textAlign: 'left',
                                            }}
                                        >
                                            Completed ({completedDayTaskEvents.length})
                                        </Button>
                                        <Collapse in={completedDayTasksExpanded}>
                                            <Stack spacing={0}>
                                                {completedDayTaskEvents.map(renderMoreDayEvent)}
                                            </Stack>
                                        </Collapse>
                                    </>
                                )}
                            </Stack>
                        </Box>
                    </Box>,
                document.body,
            )}
                <Box
                    sx={{
                        width: '100%',
                        height: '100%',
                        display: 'flex',
                        flexDirection: 'column',
                        minHeight: 0,
                    }}
                >
                    {isLoading && (
                        <LinearProgress aria-label="Loading calendar information" />
                    )}
                    {loading ? (
                        <CalendarLoadingState />
                    ) : (
                        <Box sx={{
                            flex: 1,
                            minHeight: 0,
                            display: 'flex',
                            flexDirection: 'column',
                        }}>
                    <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1 }}>
                        <Box>
                            <Typography variant="h6" fontWeight={600}>Calendar</Typography>
                            <Typography variant="caption" color="text.secondary">
                                {showTasks ? 'Tasks' : 'Tasks hidden'} · {hasVisibleStats ? `${selectedStatDefinitions.length} stat${selectedStatDefinitions.length === 1 ? '' : 's'}` : 'Stats hidden'}
                            </Typography>
                        </Box>
                        <Stack direction="row" spacing={1}>
                            <Button
                                size="small"
                                variant="outlined"
                                startIcon={<DownloadRoundedIcon />}
                                onClick={() => void handleExportEvents()}
                                disabled={loading || events.length === 0 || exportingEvents}
                            >
                                {exportingEvents ? 'Exporting…' : 'Export'}
                            </Button>
                            <Button
                                size="small"
                                variant={showTemplatePanel ? 'contained' : 'outlined'}
                                startIcon={<ViewDayIcon />}
                                onClick={() => setShowTemplatePanel(previous => !previous)}
                                disabled={loading}
                            >
                                Templates{dayTemplates.length > 0 ? ` (${dayTemplates.length})` : ''}
                            </Button>
                            <Button
                                size="small"
                                variant="outlined"
                                startIcon={<FilterListIcon />}
                                onClick={event => setFilterAnchor(event.currentTarget)}
                                disabled={loading}
                            >
                                Display
                            </Button>
                            {calendarManager}
                        </Stack>
                    </Stack>

                    <Collapse in={showTemplatePanel} timeout={180} unmountOnExit>
                        <DayTemplatePanel
                            templates={dayTemplates}
                            applyingTemplateId={applyingTemplateId}
                            error={templateActionError}
                            onCreate={anchorPosition => openTemplateCreation(undefined, anchorPosition)}
                            onEdit={openTemplateEdit}
                            onDelete={onDeleteDayTemplate}
                            onDragStart={() => setTemplateActionError(null)}
                            onPreview={openTemplatePreview}
                        />
                    </Collapse>

            <Popover
                        open={Boolean(filterAnchor)}
                        anchorEl={filterAnchor}
                        onClose={() => setFilterAnchor(null)}
                        TransitionComponent={Fade}
                        transitionDuration={{ enter: 180, exit: 140 }}
                        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
                        slotProps={{ paper: { sx: { p: 2, width: 320, maxHeight: '75vh' } } }}
                    >
                        <Typography variant="subtitle2" sx={{ mb: 1 }}>What should appear?</Typography>
                        <FormGroup>
                            <FormControlLabel
                                control={<Switch checked={showTasks} onChange={event => updateDisplayPreferences({ showTasks: event.target.checked })} />}
                                label="Show tasks"
                            />
                            {showTasks && (
                                <FormControlLabel
                                    control={<Switch checked={showDailyRecurringTasks} onChange={event => updateDisplayPreferences({ showDailyRecurringTasks: event.target.checked })} />}
                                    label="Show daily repeating tasks"
                                />
                            )}
                            {showTasks && (
                                <FormControlLabel
                                    control={<Switch checked={showStatTasks} onChange={event => updateDisplayPreferences({ showStatTasks: event.target.checked })} />}
                                    label="Show stat-linked tasks"
                                />
                            )}
                            <FormControlLabel
                                control={<Switch checked={showStats} onChange={event => updateDisplayPreferences({ showStats: event.target.checked })} />}
                                label="Show statistics"
                            />
                            <FormControlLabel
                                control={<Switch checked={showChunks} onChange={event => updateDisplayPreferences({ showChunks: event.target.checked })} />}
                                label="Show planned chunks"
                            />
                        </FormGroup>

                        {showTasks && (
                            <>
                                <Divider sx={{ my: 1.5 }} />
                                <Typography variant="caption" color="text.secondary">Task status</Typography>
                                <ToggleButtonGroup
                                    exclusive
                                    fullWidth
                                    size="small"
                                    value={taskStatus}
                                    onChange={(_, value: TaskStatusFilter | null) => value && updateDisplayPreferences({ taskStatus: value })}
                                    sx={{ mt: 0.75 }}
                                >
                                    <ToggleButton value="all">All</ToggleButton>
                                    <ToggleButton value="open">Open</ToggleButton>
                                    <ToggleButton value="completed">Done</ToggleButton>
                                </ToggleButtonGroup>

                                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
                                    Priority levels
                                </Typography>
                                <Stack direction="row" spacing={0.25} sx={{ mt: 0.25 }}>
                                    {PRIORITY_OPTIONS.map(option => (
                                        <FormControlLabel
                                            key={option.value}
                                            control={
                                                <Checkbox
                                                    size="small"
                                                    checked={priorityFilters.includes(option.value)}
                                                    onChange={() => togglePriority(option.value)}
                                                />
                                            }
                                            label={<Typography variant="caption">{option.label}</Typography>}
                                            sx={{ mr: 0.5 }}
                                        />
                                    ))}
                                </Stack>
                            </>
                        )}

                        {showStats && availableStatDefinitions.length > 0 && (
                            <>
                                <Divider sx={{ my: 1.5 }} />
                                <Stack direction="row" justifyContent="space-between" alignItems="center">
                                    <Typography variant="caption" color="text.secondary">Statistics and linked tasks to show</Typography>
                                    <Stack direction="row" spacing={0.25}>
                                        <Button size="small" onClick={() => updateDisplayPreferences({ selectedStatIds: availableStatDefinitions.map(definition => definition.id) })}>
                                            All
                                        </Button>
                                        <Button size="small" onClick={() => updateDisplayPreferences({ selectedStatIds: [] })}>
                                            None
                                        </Button>
                                    </Stack>
                                </Stack>
                                <FormGroup>
                                    {availableStatDefinitions.map(definition => (
                                        <FormControlLabel
                                            key={definition.id}
                                            control={
                                                <Checkbox
                                                    size="small"
                                                    checked={selectedStatIdsForDisplay.includes(definition.id)}
                                                    onChange={() => toggleStat(definition.id)}
                                                />
                                            }
                                            label={<Typography variant="body2" noWrap>{definition.name}</Typography>}
                                        />
                                    ))}
                                </FormGroup>
                            </>
                        )}
            </Popover>

            <Menu
                open={Boolean(dayContextMenu)}
                onClose={() => setDayContextMenu(null)}
                TransitionComponent={Fade}
                transitionDuration={{ enter: 160, exit: 120 }}
                anchorReference="anchorPosition"
                anchorPosition={dayContextMenu
                    ? { top: dayContextMenu.top, left: dayContextMenu.left }
                    : undefined}
                MenuListProps={{ dense: true }}
            >
                <MenuItem onClick={() => {
                    if (!dayContextMenu) return;
                    const { date } = dayContextMenu;
                    setDayContextMenu(null);
                    openTemplateCreation(date, { top: dayContextMenu.top, left: dayContextMenu.left });
                }}>
                    <ListItemIcon><SaveAsIcon fontSize="small" /></ListItemIcon>
                    Save day as template
                </MenuItem>
                <MenuItem onClick={() => {
                    if (dayContextMenu) onOpenDay?.(dayContextMenu.date);
                    setDayContextMenu(null);
                }}>
                    <ListItemIcon><ViewDayIcon fontSize="small" /></ListItemIcon>
                    View day
                </MenuItem>
                {dayTemplates.length > 0 && <Divider />}
                {dayTemplates.map(template => (
                    <MenuItem
                        key={template.id}
                        disabled={applyingTemplateId !== null}
                        onClick={() => {
                            if (!dayContextMenu) return;
                            const { date } = dayContextMenu;
                            setDayContextMenu(null);
                            void applyTemplateToDays(template.id, [date]);
                        }}
                    >
                        <ListItemIcon><ViewDayIcon fontSize="small" /></ListItemIcon>
                        Apply “{template.name}”
                    </MenuItem>
                ))}
            </Menu>

            <Menu
                open={Boolean(calendarItemContextMenu)}
                onClose={() => setCalendarItemContextMenu(null)}
                TransitionComponent={Fade}
                transitionDuration={{ enter: 160, exit: 120 }}
                anchorReference="anchorPosition"
                anchorPosition={calendarItemContextMenu
                    ? { top: calendarItemContextMenu.top, left: calendarItemContextMenu.left }
                    : undefined}
                MenuListProps={{ dense: true }}
            >
                {calendarItemContextMenu && (
                    <>
                        <MenuItem onClick={() => openCalendarItemEditor(calendarItemContextMenu)}>
                            <ListItemIcon><EditOutlinedIcon fontSize="small" /></ListItemIcon>
                            <ListItemText>
                                {calendarItemContextMenu.eventType === 'task' ? 'Edit task'
                                    : events.find(event => event.id === calendarItemContextMenu.eventId)?.sourceId ? 'View event' : 'Edit event'}
                            </ListItemText>
                        </MenuItem>
                        <MenuItem
                            onClick={handleCalendarItemContextDelete}
                            disabled={calendarItemContextMenu.eventType === 'task'
                                ? Boolean(tasks.find(task => task.taskId === calendarItemContextMenu.taskId)?.optimisticRecurrence)
                                : Boolean(events.find(event => event.id === calendarItemContextMenu.eventId)?.sourceId)}
                            sx={{ color: 'error.main' }}
                        >
                            <ListItemIcon sx={{ color: 'inherit' }}>
                                <DeleteOutlineRoundedIcon fontSize="small" />
                            </ListItemIcon>
                            <ListItemText>
                                {calendarItemContextMenu.eventType === 'task' ? 'Delete task' : 'Delete event'}
                            </ListItemText>
                        </MenuItem>
                    </>
                )}
            </Menu>

            <Menu
                open={Boolean(calendarDeleteScopeTarget)}
                onClose={() => setCalendarDeleteScopeTarget(null)}
                TransitionComponent={Fade}
                transitionDuration={{ enter: 160, exit: 120 }}
                anchorReference="anchorPosition"
                anchorPosition={calendarDeleteScopeTarget
                    ? { top: calendarDeleteScopeTarget.top, left: calendarDeleteScopeTarget.left }
                    : undefined}
                MenuListProps={{ dense: true }}
            >
                <MenuItem onClick={() => chooseCalendarDeleteScope('occurrence')}>
                    This occurrence
                </MenuItem>
                {calendarDeleteScopeIsRecurring && (
                    <MenuItem onClick={() => chooseCalendarDeleteScope('future')}>
                        Future occurrences
                    </MenuItem>
                )}
                <MenuItem onClick={() => chooseCalendarDeleteScope('series')}>
                    All occurrences
                </MenuItem>
            </Menu>

                    <Box
                        ref={calendarFrameRef}
                        sx={{
                            flex: 1,
                            display: 'flex',
                            flexDirection: 'column',
                            minHeight: 0,
                            height: '100%',
                        '& .fc': {
                            fontFamily: theme.typography.fontFamily,
                        },
                        '& .fc-theme-standard td, & .fc-theme-standard th': {
                            border: 'none',
                        },
                        '& .fc-scrollgrid': {
                            border: 'none',
                        },
                        '& .fc-daygrid-day': {
                            border: 'none',
                            outline: `1px solid ${theme.palette.divider}`,
                            outlineOffset: '-1px',
                            background: theme.palette.mode === 'dark'
                                ? 'rgba(255, 255, 255, 0.03)'
                                : 'rgba(0, 0, 0, 0.02)',
                            margin: '1px',
                            borderRadius: '0px',
                            transition: 'background-color 160ms ease',
                            cursor: 'pointer',
                            '&:hover': {
                                background: theme.palette.mode === 'dark'
                                    ? 'rgba(255, 255, 255, 0.08)'
                                    : 'rgba(0, 0, 0, 0.05)',
                            },
                        },
                        '& .fc .fc-highlight': {
                            background: theme.palette.mode === 'dark'
                                ? 'rgba(255, 255, 255, 0.08)'
                                : 'rgba(0, 0, 0, 0.05)',
                        },
                        '& .fc-daygrid-day.calendar-template-drop-target': {
                            background: `${theme.palette.primary.main}35 !important`,
                            outline: `2px solid ${theme.palette.primary.main}`,
                            outlineOffset: '-2px',
                        },
                        '& .fc-daygrid-day-frame': {
                            minHeight: '80px',
                            display: 'flex',
                            flexDirection: 'column',
                            padding: '4px',
                        },
                        '& .fc-dayGridWeek-view .fc-daygrid-day-frame': {
                            minHeight: '120px',
                            padding: '2px 0 8px',
                        },
                        '& .fc-dayGridWeek-view': {
                            width: '100%',
                            maxWidth: 'none',
                            margin: 0,
                        },
                        // Week view: open columns split by hairlines, today marked by a filled date
                        // circle and a faint column tint rather than a box.
                        '& .fc-dayGridWeek-view .fc-col-header-cell': {
                            opacity: 1,
                            padding: '8px 4px 10px',
                            borderBottom: `1px solid ${alpha(theme.palette.text.primary, theme.palette.mode === 'dark' ? 0.08 : 0.07)}`,
                            textTransform: 'none',
                        },
                        '& .fc-dayGridWeek-view .fc-col-header-cell-cushion': {
                            padding: 0,
                            color: theme.palette.text.primary,
                            textDecoration: 'none',
                        },
                        '& .calendar-week-header': {
                            alignItems: 'center',
                            display: 'inline-flex',
                            flexDirection: 'column',
                            gap: '4px',
                        },
                        '& .calendar-week-header-weekday': {
                            color: theme.palette.text.secondary,
                            fontSize: '0.7rem',
                            fontWeight: 600,
                            letterSpacing: '0.08em',
                            textTransform: 'uppercase',
                        },
                        '& .calendar-week-header-date': {
                            alignItems: 'center',
                            borderRadius: '50%',
                            display: 'inline-flex',
                            fontSize: '1.05rem',
                            fontWeight: 500,
                            height: '32px',
                            justifyContent: 'center',
                            width: '32px',
                        },
                        '& .fc-dayGridWeek-view .fc-col-header-cell.fc-day-today .calendar-week-header-weekday': {
                            color: theme.palette.primary.main,
                        },
                        '& .fc-dayGridWeek-view .fc-col-header-cell.fc-day-today .calendar-week-header-date': {
                            backgroundColor: theme.palette.primary.main,
                            color: theme.palette.primary.contrastText,
                            fontWeight: 700,
                        },
                        '& .fc-dayGridWeek-view .fc-col-header-cell.fc-day-past .calendar-week-header-date': {
                            color: theme.palette.text.secondary,
                        },
                        '& .fc-dayGridWeek-view .fc-daygrid-day': {
                            background: 'transparent',
                            margin: 0,
                            outline: 'none',
                            '&:hover': {
                                background: alpha(theme.palette.text.primary, theme.palette.mode === 'dark' ? 0.04 : 0.025),
                            },
                        },
                        '& .fc-dayGridWeek-view .fc-daygrid-day + .fc-daygrid-day': {
                            borderLeft: `1px solid ${alpha(theme.palette.text.primary, theme.palette.mode === 'dark' ? 0.08 : 0.07)} !important`,
                        },
                        '& .fc-dayGridWeek-view .fc-daygrid-day.fc-day-today': {
                            background: `${alpha(theme.palette.primary.main, theme.palette.mode === 'dark' ? 0.07 : 0.05)} !important`,
                            outline: 'none',
                        },
                        '& .fc-dayGridWeek-view .calendar-day-cell-header': {
                            minHeight: '24px',
                        },
                        '& .fc-dayGridWeek-view .fc-daygrid-event-harness': {
                            // FullCalendar measures the harness height to position spanning bars.
                            // Bottom margin is excluded from that height, so use padding for the gap.
                            margin: '0 6px',
                            paddingBottom: '4px',
                        },
                        '& .fc-dayGridWeek-view .fc-daygrid-event': {
                            margin: 0,
                            padding: '5px 8px',
                            overflow: 'visible',
                            textOverflow: 'clip',
                            whiteSpace: 'normal',
                        },
                        '& .fc-dayGridWeek-view .calendar-event-title': {
                            overflow: 'visible',
                            textOverflow: 'clip',
                            whiteSpace: 'normal',
                            overflowWrap: 'anywhere',
                        },
                        '& .fc-daygrid-day-top': {
                            flexDirection: 'row',
                            justifyContent: 'flex-start',
                        },
                        '& .fc-daygrid-day-top > .fc-daygrid-day-number': {
                            alignItems: 'center',
                            display: 'flex',
                            flex: '1 1 auto',
                            minWidth: 0,
                            padding: 0,
                        },
                        '& .calendar-day-cell-header': {
                            alignItems: 'center',
                            display: 'flex',
                            justifyContent: 'space-between',
                            minHeight: '28px',
                            padding: '0 2px 0 4px',
                            width: '100%',
                        },
                        '& .calendar-template-day-button, & .calendar-template-day-button-placeholder': {
                            flex: '0 0 24px',
                            height: '24px',
                            width: '24px',
                        },
                        '& .calendar-template-day-button': {
                            borderRadius: '4px',
                            color: `${theme.palette.primary.main} !important`,
                            fontSize: '1rem',
                            padding: 0,
                            '&:hover': {
                                backgroundColor: theme.palette.action.hover,
                            },
                        },
                        '& .calendar-day-number': {
                            alignItems: 'center',
                            display: 'inline-flex',
                            height: '24px',
                            lineHeight: 1,
                            padding: '0 4px',
                        },
                        '& .fc-daygrid-day.fc-day-today': {
                            background: `${alpha(theme.palette.primary.main, theme.palette.mode === 'dark' ? 0.07 : 0.05)} !important`,
                        },
                        '& .fc-dayGridMonth-view .fc-daygrid-day.fc-day-today .calendar-day-number': {
                            backgroundColor: theme.palette.primary.main,
                            borderRadius: '12px',
                            color: theme.palette.primary.contrastText,
                            fontWeight: 700,
                            justifyContent: 'center',
                            minWidth: '24px',
                        },
                        '& .fc-col-header-cell': {
                            border: 'none',
                            background: 'transparent',
                            fontWeight: 600,
                            textTransform: 'uppercase',
                            fontSize: '0.75rem',
                            opacity: 0.7,
                            padding: '12px 4px',
                        },
                        '& .fc-daygrid-event': {
                            borderStyle: 'solid',
                            borderWidth: '1px',
                            borderRadius: '6px',
                            padding: '4px 8px',
                            margin: '2px',
                            boxShadow: 'none',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            '&:hover:not(.calendar-neutral-event)': {
                                filter: theme.palette.mode === 'dark' ? 'brightness(1.12)' : 'brightness(0.96)',
                            },
                        },
                        '& .fc-daygrid-event-dot': {
                            display: 'none',
                        },
                        '& .fc .calendar-tentative-event': {
                            borderStyle: 'dashed !important',
                        },
                        // Planned time is shaded like pencil, the same in every view, including the
                        // dot-style timed entries of month cells that ignore the event's own colours.
                        '& .fc .calendar-planned-activity:not(.calendar-cancelled-event)': {
                            background: `${plannedTimeFill('activity', theme)} !important`,
                            border: `1px solid ${alpha(theme.palette.text.primary, 0.2)} !important`,
                            borderLeft: `3px solid var(--chunk-color, ${alpha(theme.palette.text.primary, 0.35)}) !important`,
                            color: `${theme.palette.text.primary} !important`,
                        },
                        '& .fc .calendar-planned-focus:not(.calendar-cancelled-event)': {
                            background: `${plannedTimeFill('focus', theme)} !important`,
                            border: `1px dashed ${alpha(theme.palette.text.primary, 0.35)} !important`,
                            color: `${theme.palette.text.primary} !important`,
                        },
                        '& .fc :is(.calendar-planned-activity, .calendar-planned-focus) .fc-event-main': {
                            color: `${theme.palette.text.primary} !important`,
                        },
                        '& .fc .calendar-cancelled-event': {
                            borderColor: `${theme.palette.error.main} !important`,
                            borderStyle: 'dotted !important',
                            color: `${theme.palette.text.secondary} !important`,
                            opacity: 0.75,
                        },
                        '& .fc .calendar-cancelled-event .fc-event-main': {
                            color: `${theme.palette.text.secondary} !important`,
                        },
                        '& .fc .calendar-cancelled-event .calendar-event-title': {
                            textDecoration: 'line-through',
                            textDecorationColor: theme.palette.text.secondary,
                        },
                        '& .fc .calendar-neutral-event:not(.calendar-task-event)': {
                            backgroundColor: 'transparent !important',
                            borderColor: `${theme.palette.divider} !important`,
                            color: `${theme.palette.text.primary} !important`,
                        },
                        // A task stretched over the days it may be done on: the task's own accent bar
                        // where it starts, a track fading through the window and a cap on its last day.
                        '& .fc .calendar-task-window': {
                            background: 'linear-gradient(90deg, color-mix(in srgb, var(--window-color) 18%, transparent), color-mix(in srgb, var(--window-color) 5%, transparent)) !important',
                        },
                        '& .fc .calendar-task-window:not(.fc-event-start)': {
                            borderLeftWidth: '1px !important',
                            borderLeftStyle: 'dashed !important',
                            borderLeftColor: `${theme.palette.divider} !important`,
                        },
                        '& .fc .calendar-task-window.fc-event-end': {
                            borderRightWidth: '3px !important',
                            borderRightColor: 'var(--window-color) !important',
                            borderTopRightRadius: '6px !important',
                            borderBottomRightRadius: '6px !important',
                        },
                        '& .fc .calendar-task-window:not(.fc-event-end)': {
                            borderTopRightRadius: '0 !important',
                            borderBottomRightRadius: '0 !important',
                        },
                        '& .fc .calendar-task-window-until': {
                            color: theme.palette.text.secondary,
                            fontSize: '0.72rem',
                            flexShrink: 0,
                            ml: 0.75,
                            whiteSpace: 'nowrap',
                        },
                        '& .fc .calendar-task-event:hover': {
                            backgroundColor: `${theme.palette.action.hover} !important`,
                        },
                        '& .fc .calendar-task-event': {
                            borderTopColor: `${theme.palette.divider} !important`,
                            borderRightColor: `${theme.palette.divider} !important`,
                            borderBottomColor: `${theme.palette.divider} !important`,
                            borderLeftWidth: '3px !important',
                            borderTopLeftRadius: '0 !important',
                            borderBottomLeftRadius: '0 !important',
                        },
                        '& .fc-daygrid-event .fc-event-main': {
                            display: 'flex',
                            minWidth: 0,
                            width: '100%',
                        },
                        '& .calendar-event-content': {
                            alignItems: 'center',
                            display: 'flex',
                            gap: '4px',
                            minWidth: 0,
                            width: '100%',
                        },
                        '& .calendar-event-title': {
                            flex: '1 1 auto',
                            minWidth: 0,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                        },
                        '& .calendar-event-time': {
                            flex: '0 0 auto',
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            marginLeft: 'auto',
                            paddingLeft: '4px',
                        },
                        ...calendarEventFillStyles,
                        }}
                    >
                        {planningWeek && (
                            <WeekPlanner
                                key={planningWeek.toISOString()}
                                weekStart={planningWeek}
                                items={calendarEvents}
                                tasks={tasks}
                                statDefinitions={availableStatDefinitions}
                                onClose={closeWeekPlanner}
                                onSave={saveWeekPlan}
                                onChangeWeek={changePlanningWeek}
                                onOpenItem={openPlannerItem}
                                onMoveItem={movePlannerItem}
                                onCreateEvent={startEventAt}
                                onApplyTemplate={(templateId, date) => void handleTemplateDrop(templateId, date)}
                            />
                        )}
                        <Box sx={{ display: planningWeek ? 'none' : 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
                            <CalendarHeader
                                title={calendarTitle}
                                activeView={isWeekView ? 'week' : 'month'}
                                todayDisabled={todayInView}
                                previousLabel={isWeekView ? 'Previous week' : 'Previous month'}
                                nextLabel={isWeekView ? 'Next week' : 'Next month'}
                                onPrevious={() => calendarRef.current?.getApi().prev()}
                                onNext={() => calendarRef.current?.getApi().next()}
                                onToday={() => calendarRef.current?.getApi().today()}
                                onSelectView={handleSelectTimeframe}
                                showDayView={Boolean(onOpenDayView)}
                                actions={canPlanWeek ? (
                                    <Tooltip title="Plan stats into this week">
                                        <Button size="small" variant="outlined" onClick={openWeekPlanner}>
                                            Plan the week
                                        </Button>
                                    </Tooltip>
                                ) : undefined}
                                sx={{ mb: 1.5 }}
                            />
                            <Box sx={{ flex: 1, minHeight: 0 }}>
                                <FullCalendar
                                    ref={calendarRef}
                                    plugins={[dayGridPlugin, interactionPlugin]}
                                    initialView={initialView}
                                    initialDate={initialDate}
                                    headerToolbar={false}
                                    height="100%"
                                    fixedMirrorParent={document.body}
                                    events={calendarEvents}
                                    dayCellContent={renderDayCellContent}
                                    dayHeaderContent={renderDayHeaderContent}
                                    eventContent={renderEventContent}
                                    eventOrder="eventTypeOrder,start,title"
                                    eventDidMount={handleEventDidMount}
                                    eventWillUnmount={handleEventWillUnmount}
                                    eventClick={handleEventClick}
                                    eventDrop={handleEventDrop}
                                    droppable={true}
                                    drop={handleExpandedCalendarDrop}
                                    dateClick={handleDateClick}
                                    datesSet={handleDatesSet}
                                    dayCellDidMount={handleDayCellDidMount}
                                    dayCellWillUnmount={handleDayCellWillUnmount}
                                    dayMaxEvents={isWeekView ? false : 4}
                                    moreLinkDidMount={handleMoreLinkDidMount}
                                    moreLinkWillUnmount={handleMoreLinkWillUnmount}
                                />
                            </Box>
                        </Box>
                    </Box>
                        </Box>
                    )}
            </Box>

            <CompactPopover
                open={editingDialogOpen}
                onClose={closeEditingDialog}
                anchorPosition={calendarPopupAnchorPosition ?? undefined}
                TransitionComponent={Fade}
                transitionDuration={{ enter: 180, exit: 140 }}
                fullWidth
                maxWidth="sm"
                slotProps={{
                    paper: {
                        sx: {
                            backgroundColor: theme.palette.mode === 'dark'
                                ? 'rgba(30, 30, 30, 0.98)'
                                : 'rgba(250, 250, 250, 0.98)',
                            boxShadow: theme.shadows[8],
                            maxHeight: '80vh',
                            pt: 1,
                        },
                    },
                }}
            >
                <Box sx={{ pt: 2 }}>
                    {editingDate && (
                        <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ px: 2 }}>
                            <Typography variant="caption" color="text.secondary">
                                {format(new Date(editingDate + 'T12:00:00'), 'MMMM d, yyyy')}
                            </Typography>
                            <Button size="small" onClick={event => openTemplateCreation(editingDate, { top: event.clientY, left: event.clientX })}>
                                Save day as template
                            </Button>
                        </Stack>
                    )}
                    <Tabs
                        value={activeTab}
                        onChange={(_, value: CreateTab) => setActiveTab(value)}
                        sx={{ px: 2, borderBottom: 1, borderColor: 'divider' }}
                        variant="fullWidth"
                    >
                        <Tab value="event" label="Event" />
                        <Tab value="task" label="Task" />
                        {hasVisibleStats && !isFutureDate && <Tab value="stats" label="Stats" />}
                    </Tabs>
                </Box>

                <DialogContent dividers sx={{ p: 0 }}>
                    {activeTab === 'event' && editingDate && (
                        <CalendarEventForm
                            key={`${editingDate}:${creationSpan?.start ?? ''}`}
                            initialDate={editingDate}
                            initialStartTime={creationSpan?.start}
                            initialEndTime={creationSpan?.end}
                            initialTitle={creationName}
                            onTitleChange={setCreationName}
                            calendars={calendars}
                            visibleCalendars={visibleCalendars}
                            onSave={async event => {
                                setEditingDialogOpen(false);
                                backgroundWork.run(`Adding “${event.title}”…`, `Couldn't add “${event.title}”`,
                                    () => onCreateEvent(event));
                            }}
                            onCancel={closeEditingDialog}
                        />
                    )}
                    {activeTab === 'task' && (
                        editingDate && (
                            <CalendarTaskForm
                                key={editingDate}
                                initialDate={editingDate}
                                initialName={creationName}
                                onNameChange={setCreationName}
                                visibleCalendars={visibleCalendars}
                                onSave={handleTaskSubmit}
                                onCancel={closeEditingDialog}
                            />
                        )
                    )}
                    {activeTab === 'stats' && hasVisibleStats && editingDate && (
                        <DateStatCheckIn
                            date={editingDate}
                            definitions={selectedStatDefinitions}
                            onSaved={() => {
                                setStatRefreshKey(key => key + 1);
                                setEditingDialogOpen(false);
                            }}
                        />
                    )}
                </DialogContent>
            </CompactPopover>

            <Popover
                open={calendarDeleteConfirmationOpen}
                onClose={() => !calendarDeleting && closeCalendarDeleteConfirmation()}
                anchorReference="anchorPosition"
                anchorPosition={calendarDeleteTarget
                    ? { top: calendarDeleteTarget.top, left: calendarDeleteTarget.left }
                    : undefined}
                TransitionComponent={Fade}
                transitionDuration={{ enter: 180, exit: 140 }}
                slotProps={{
                    paper: {
                        sx: {
                            boxSizing: 'border-box',
                            p: 1.25,
                            width: 'min(calc(100vw - 24px), 280px)',
                            maxWidth: 'min(calc(100vw - 24px), 280px)',
                            borderRadius: 1.5,
                        },
                    },
                }}
            >
                <Box>
                    <Typography variant="subtitle1" fontWeight={600} sx={{ fontSize: '0.9rem', lineHeight: 1.3 }}>
                        {calendarDeleteScope === 'occurrence'
                            ? 'Delete this occurrence?'
                            : calendarDeleteScope === 'future'
                                ? 'Delete future occurrences?'
                            : calendarDeleteTarget?.eventType === 'calendarEvent'
                                ? 'Delete event?'
                                : calendarDeleteTask?.taskSeriesId
                                    ? 'Delete task series?'
                                    : 'Delete task?'}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, fontSize: '0.8rem', lineHeight: 1.4 }}>
                        {calendarDeleteTarget?.eventType === 'task'
                            ? calendarDeleteScope === 'occurrence'
                                ? `Delete “${calendarDeleteTask?.name ?? 'this task'}” from this date? This occurrence will be removed from your calendar.`
                                : calendarDeleteScope === 'future'
                                    ? `Delete occurrences of “${calendarDeleteTask?.name ?? 'this task'}” after this date? This occurrence will remain.`
                                : calendarDeleteTask?.taskSeriesId
                                    ? `Delete “${calendarDeleteTask.name}” and all occurrences in its series?`
                                    : `Delete “${calendarDeleteTask?.name ?? 'this task'}” and its subtasks?`
                            : calendarDeleteScope === 'occurrence'
                                ? 'This occurrence will be removed from your calendar. This cannot be undone.'
                                : calendarDeleteScope === 'future'
                                    ? 'All later occurrences will be removed from your calendar. This occurrence will remain.'
                                : calendarDeleteEvent && (calendarDeleteEvent.recurrenceFrequency ?? 'NONE') !== 'NONE'
                                    ? 'All occurrences of this event will be removed from your calendar. This cannot be undone.'
                                    : 'This event will be removed from your calendar. This cannot be undone.'}
                    </Typography>
                    {calendarDeleteError && <Alert severity="error" sx={{ mt: 1 }}>{calendarDeleteError}</Alert>}
                    <Stack direction="row" justifyContent="flex-end" spacing={0.5} sx={{ mt: 1 }}>
                        <Button size="small" onClick={closeCalendarDeleteConfirmation} disabled={calendarDeleting}>
                            Keep {calendarDeleteTarget?.eventType === 'task' ? 'task' : 'event'}
                        </Button>
                        <Button size="small" color="error" variant="contained" onClick={() => void handleCalendarDelete()} disabled={calendarDeleting}>
                            {calendarDeleting ? 'Deleting…' : 'Delete'}
                        </Button>
                    </Stack>
                </Box>
            </Popover>

            <DayTemplateCreationDialog
                open={templateCreationOpen}
                anchorPosition={calendarPopupAnchorPosition ?? undefined}
                initialDate={templateSourceDate}
                events={events.filter(event => visibleCalendarIds.has(event.calendarId))}
                tasks={tasks.filter(task => visibleCalendarIds.has(task.calendarId ?? ''))}
                calendars={calendars}
                defaultCalendarId={calendars.find(calendar => calendar.defaultCalendar)?.id ?? ''}
                template={templateEditTarget}
                onSave={handleSaveTemplate}
                onClose={() => {
                    setTemplateCreationOpen(false);
                    setTemplateEditTarget(null);
                }}
            />

            <DayTemplatePreviewPopover
                template={templatePreview}
                anchorEl={templatePreviewAnchor}
                onClose={() => {
                    setTemplatePreviewAnchor(null);
                    setTemplatePreview(null);
                }}
                applyDays={shownWeekDays}
                applying={applyingTemplateId !== null}
                onApplyToDays={(template, dates) => {
                    setTemplatePreviewAnchor(null);
                    setTemplatePreview(null);
                    void applyTemplateToDays(template.id, dates);
                }}
            />

            <MoveScopeDialog title={moveScopeRequest?.title ?? null} onChoose={chooseMoveScope} />

            <CompactPopover
                open={selectedEventDialogOpen}
                onClose={() => setSelectedEventDialogOpen(false)}
                anchorPosition={calendarPopupAnchorPosition ?? undefined}
                TransitionComponent={Fade}
                transitionDuration={{ enter: 180, exit: 140 }}
                fullWidth
                maxWidth="sm"
                slotProps={{ paper: { sx: { borderRadius: '8px', pt: 1 } } }}
            >
                {selectedCalendarEvent?.sourceId ? (
                    <Stack key={selectedCalendarEvent.id} spacing={1} sx={{ p: 2, minWidth: 280 }}>
                        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                            <Typography
                                variant="subtitle1"
                                fontWeight={700}
                                sx={{ textDecoration: selectedCalendarEvent.status === 'CANCELLED' ? 'line-through' : 'none' }}
                            >
                                {selectedCalendarEvent.title}
                            </Typography>
                            {selectedCalendarEvent.status === 'CANCELLED' && (
                                <Chip size="small" label="Cancelled" color="error" variant="outlined" />
                            )}
                        </Stack>
                        <Typography variant="body2" color="text.secondary">
                            {selectedCalendarEvent.allDay
                                ? `${selectedCalendarEvent.startDate} – ${selectedCalendarEvent.endDate}`
                                : `${new Date(selectedCalendarEvent.startTime!).toLocaleString()} – ${new Date(selectedCalendarEvent.endTime!).toLocaleString()}`}
                        </Typography>
                        {selectedImportedEventPresentation?.meetingUrl && (
                            <Button
                                component="a"
                                href={selectedImportedEventPresentation.meetingUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                variant="outlined"
                                size="small"
                                sx={{ alignSelf: 'flex-start', textTransform: 'none' }}
                                aria-label={`Join meeting for ${selectedCalendarEvent.title}`}
                            >
                                Join meeting
                            </Button>
                        )}
                        {selectedImportedEventPresentation?.description && (
                            <Typography
                                variant="body2"
                                sx={{ maxHeight: 140, overflowY: 'auto', overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}
                            >
                                {selectedImportedEventPresentation.description}
                            </Typography>
                        )}
                        {!isImportedEventPast(selectedCalendarEvent) && (
                            <Stack spacing={1} sx={{ pt: 0.75 }}>
                                <TextField
                                    select
                                    label="Apply reminder to"
                                    size="small"
                                    value={importedReminderScope}
                                    onChange={event => setImportedReminderScopeSelection({
                                        eventId: selectedCalendarEvent.id,
                                        scope: event.target.value as CalendarEventReminderScope,
                                    })}
                                    onClick={event => event.stopPropagation()}
                                    fullWidth
                                >
                                    <MenuItem value="EVENT">This event</MenuItem>
                                    <MenuItem value="SERIES">All recurrences</MenuItem>
                                </TextField>
                                <TaskReminderPicker
                                    value={selectedCalendarEvent.reminderMinutesBefore}
                                    targetLabel="event"
                                    scheduledAt={importedEventReminderStart(selectedCalendarEvent)}
                                    preventPastReminders
                                    disableNewReminders={selectedCalendarEvent.status === 'CANCELLED'}
                                    onChange={minutesBefore => {
                                        const version = ++importedReminderMutationVersionRef.current;
                                        setImportedReminderError(null);
                                        void onUpdateImportedEventReminder(
                                            selectedCalendarEvent.id, minutesBefore, importedReminderScope,
                                        )
                                            .catch(error => {
                                                console.error('Failed to save imported event reminder:', error);
                                                if (importedReminderMutationVersionRef.current === version) {
                                                    setImportedReminderError({
                                                        eventId: selectedCalendarEvent.id,
                                                        message: 'Could not save the reminder. Try again.',
                                                    });
                                                }
                                            });
                                    }}
                                />
                                {selectedCalendarEvent.reminderMinutesBefore != null && (
                                    <AlarmSettings target={`events/${selectedCalendarEvent.id}`} repeating />
                                )}
                                {importedReminderError?.eventId === selectedCalendarEvent.id && (
                                    <Alert severity="error">{importedReminderError.message}</Alert>
                                )}
                            </Stack>
                        )}
                        <Typography variant="caption" color="text.secondary">Imported event details are read-only</Typography>
                    </Stack>
                ) : selectedCalendarEvent && (
                    <CalendarEventForm
                        key={`${selectedCalendarEvent.id}-${selectedCalendarEventOccurrence?.occurrenceKey ?? 'series'}`}
                        initialDate={selectedCalendarEvent.startDate
                            ?? format(new Date(selectedCalendarEvent.startTime!), 'yyyy-MM-dd')}
                        event={selectedCalendarEvent}
                        calendars={calendars}
                        visibleCalendars={visibleCalendars}
                        occurrenceKey={selectedCalendarEventOccurrence?.occurrenceKey}
                        occurrenceDate={selectedCalendarEventOccurrence?.occurrenceDate}
                        occurrenceStatus={selectedCalendarEventOccurrence?.status}
                        onSave={async event => {
                            setSelectedEventDialogOpen(false);
                            backgroundWork.run(`Saving “${event.title}”…`, `Couldn't save “${event.title}”`,
                                () => onUpdateEvent(selectedCalendarEvent.id, event));
                        }}
                        onCancelOccurrence={selectedEventSelection
                            ? async () => {
                                setSelectedEventDialogOpen(false);
                                backgroundWork.run('Cancelling this occurrence…', "Couldn't cancel this occurrence",
                                    () => onCancelEventOccurrence(selectedCalendarEvent.id, selectedEventSelection.occurrenceKey));
                            }
                            : undefined}
                        onRestoreOccurrence={selectedEventSelection
                            ? async () => {
                                setSelectedEventDialogOpen(false);
                                backgroundWork.run('Restoring this occurrence…', "Couldn't restore this occurrence",
                                    () => onRestoreEventOccurrence(selectedCalendarEvent.id, selectedEventSelection.occurrenceKey));
                            }
                            : undefined}
                        onUpdateOccurrenceStatus={selectedEventSelection
                            ? async status => {
                                await onUpdateEventOccurrenceStatus(
                                    selectedCalendarEvent.id,
                                    selectedEventSelection.occurrenceKey,
                                    status,
                                );
                            }
                            : undefined}
                        onDeleteOccurrence={selectedEventSelection
                            ? async () => {
                                setSelectedEventDialogOpen(false);
                                backgroundWork.run('Deleting this occurrence…', "Couldn't delete this occurrence",
                                    () => onDeleteEventOccurrence(selectedCalendarEvent.id, selectedEventSelection.occurrenceKey));
                            }
                            : undefined}
                        onDeleteFutureOccurrences={selectedEventSelection
                            ? async () => {
                                setSelectedEventDialogOpen(false);
                                backgroundWork.run('Deleting the following occurrences…', "Couldn't delete the following occurrences",
                                    () => onDeleteEventFutureOccurrences(selectedCalendarEvent.id, selectedEventSelection.occurrenceKey));
                            }
                            : undefined}
                        onDelete={async () => {
                            setSelectedEventDialogOpen(false);
                            backgroundWork.run(`Deleting “${selectedCalendarEvent.title}”…`, `Couldn't delete “${selectedCalendarEvent.title}”`,
                                () => onDeleteEvent(selectedCalendarEvent.id));
                        }}
                        onCancel={() => setSelectedEventDialogOpen(false)}
                    />
                )}
            </CompactPopover>

            <CompactPopover
                open={selectedTaskGroupDialogOpen}
                onClose={() => setSelectedTaskGroupDialogOpen(false)}
                anchorPosition={calendarPopupAnchorPosition ?? undefined}
                TransitionComponent={Fade}
                transitionDuration={{ enter: 180, exit: 140 }}
                fullWidth
                maxWidth="xs"
                slotProps={{ paper: { sx: { borderRadius: '8px' } } }}
            >
                <DialogTitle sx={{ px: 2, py: 1.25, fontSize: '1rem' }}>
                    {selectedTaskGroup?.name || 'Task group'}
                </DialogTitle>
                <DialogContent dividers sx={{ p: 0, maxHeight: 'min(60vh, 420px)', overflowY: 'auto' }}>
                    {selectedTaskGroupTasks.length > 0 ? (
                        <List disablePadding>
                            {selectedTaskGroupTasks.map(task => (
                                <ListItem key={task.taskId} disablePadding divider>
                                    <ListItemButton
                                        onClick={event => openTaskEditor(task, { top: event.clientY, left: event.clientX })}
                                        sx={{ px: 2, py: 0.75 }}
                                    >
                                        <ListItemText
                                            primary={task.name || 'Untitled Task'}
                                            secondary={`${format(new Date(task.scheduledPerformDateTime!), 'MMM d, yyyy, HH:mm')} · ${task.completed ? 'Completed' : 'Open'}`}
                                            primaryTypographyProps={{
                                                sx: {
                                                    textDecoration: task.completed ? 'line-through' : 'none',
                                                    color: task.completed ? 'text.secondary' : 'text.primary',
                                                },
                                            }}
                                        />
                                    </ListItemButton>
                                </ListItem>
                            ))}
                        </List>
                    ) : (
                        <Box sx={{ p: 2 }}>
                            <Typography color="text.secondary">
                                No tasks in this group match the current calendar filters.
                            </Typography>
                        </Box>
                    )}
                </DialogContent>
                <DialogActions sx={{ px: 1.5, py: 0.75 }}>
                    <Button onClick={() => setSelectedTaskGroupDialogOpen(false)}>Close</Button>
                </DialogActions>
            </CompactPopover>

            <CompactPopover
                open={taskDialogOpen}
                onClose={() => !taskDeleting && closeTaskDialog()}
                anchorPosition={calendarPopupAnchorPosition ?? undefined}
                TransitionComponent={Fade}
                transitionDuration={{ enter: 180, exit: 140 }}
                fullWidth
                maxWidth="sm"
                slotProps={{ paper: { sx: { borderRadius: '8px', pt: 1 } } }}
            >
                <DialogTitle component="div" sx={{ pl: 1, pr: 1.5, pt: 1.25, pb: 0.5 }}>
                    <Stack direction="row" alignItems="center" spacing={1}>
                        <Checkbox
                            size="small"
                            checked={Boolean(taskDraft?.completed)}
                            onChange={event => handleTaskCompletionChange(event.target.checked)}
                            inputProps={{ 'aria-label': `Mark ${selectedTask?.name ?? 'task'} as ${taskDraft?.completed ? 'incomplete' : 'complete'}` }}
                            sx={{ p: 0.5, ml: -0.5 }}
                        />
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                            <InputBase
                                value={taskDraft?.name ?? selectedTask?.name ?? ''}
                                onChange={event => setTaskDraft(prev => prev
                                    ? { ...prev, name: event.target.value }
                                    : prev)}
                                onKeyDown={event => {
                                    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
                                    event.preventDefault();
                                    if (!taskSaving && !taskDeleting && !selectedTask?.optimisticRecurrence
                                        && (taskDraft?.name ?? '').trim()) void handleTaskSave();
                                }}
                                inputProps={{ 'aria-label': 'Task title' }}
                                fullWidth
                                sx={{
                                    fontSize: '1.25rem',
                                    fontWeight: 500,
                                    lineHeight: 1.6,
                                    '& input': {
                                        p: 0,
                                        borderBottom: '1px solid transparent',
                                        '&:hover': { borderBottomColor: 'divider' },
                                        '&:focus': { borderBottomColor: 'primary.main' },
                                    },
                                }}
                            />
                        </Box>
                        <CalendarChipSelect
                            calendars={calendars}
                            value={taskDraft?.calendarId ?? selectedTask?.calendarId ?? ''}
                            onChange={(calendarId, anchorEl) => {
                                if (calendarId === (taskDraft?.calendarId ?? selectedTask?.calendarId ?? '')) return;
                                if (selectedTask?.taskSeriesId && anchorEl) {
                                    setTaskCalendarScopeRequest({ anchorEl, calendarId });
                                    return;
                                }
                                setTaskDraft(previous => previous ? { ...previous, calendarId } : previous);
                            }}
                        />
                    </Stack>
                </DialogTitle>
                <DialogContent sx={{ pt: 1 }}>
                    {taskDraft && selectedTask && (
                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
                            <Box>
                                <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.75, textAlign: 'left' }}>
                                    Priority
                                </Typography>
                                <Box sx={{ display: 'flex', gap: 1 }}>
                                    {PRIORITY_OPTIONS.map(option => {
                                        const selected = (taskDraft.importance ?? selectedTask.importance) === option.value;
                                        return (
                                            <Chip
                                                key={option.label}
                                                label={option.label}
                                                onClick={event => handleTaskPriorityChipClick(event, option.value)}
                                                sx={{
                                                    borderColor: option.color,
                                                    color: selected ? '#fff' : option.color,
                                                    backgroundColor: selected ? option.color : 'transparent',
                                                    border: `1px solid ${option.color}`,
                                                    cursor: 'pointer',
                                                    fontWeight: selected ? 600 : 400,
                                                }}
                                            />
                                        );
                                    })}
                                </Box>
                            </Box>

                            <LocalizationProvider dateAdapter={AdapterDateFns}>
                                <Box>
                                    <Box
                                        sx={{
                                            display: 'grid',
                                            gridTemplateColumns: selectedTask.parentId
                                                ? 'minmax(0, 1fr)'
                                                : { xs: 'minmax(0, 1fr)', sm: 'minmax(0, 3fr) minmax(0, 1fr)' },
                                            gap: 1.25,
                                            alignItems: 'start',
                                        }}
                                    >
                                        <Box sx={{ minWidth: 0 }}>
                                            <Collapse
                                                in={Boolean(taskDraft.scheduledPerformDateTime)
                                                    && recurrenceDraft.recurrenceFrequency !== 'NONE'}
                                                timeout={180}
                                                unmountOnExit
                                            >
                                                <TimePicker
                                                    label="Schedule"
                                                    value={taskDraft.scheduledPerformDateTime
                                                        ? new Date(taskDraft.scheduledPerformDateTime)
                                                        : null}
                                                    onChange={handleTaskDateChange}
                                                    ampm={false}
                                                    slotProps={{
                                                        field: { clearable: false },
                                                        textField: { size: 'small', fullWidth: true },
                                                        popper: { sx: timePopperSx },
                                                    }}
                                                />
                                            </Collapse>
                                            <Collapse
                                                in={!taskDraft.scheduledPerformDateTime
                                                    || recurrenceDraft.recurrenceFrequency === 'NONE'}
                                                timeout={180}
                                                unmountOnExit
                                            >
                                                <DateTimePicker
                                                    label="Schedule"
                                                    value={taskDraft.scheduledPerformDateTime
                                                        ? new Date(taskDraft.scheduledPerformDateTime)
                                                        : null}
                                                    onChange={handleTaskDateChange}
                                                    ampm={false}
                                                    slotProps={{
                                                        field: { clearable: true },
                                                        textField: { size: 'small', fullWidth: true },
                                                    }}
                                                />
                                            </Collapse>
                                        </Box>
                                        {!selectedTask.parentId && recurrenceLoading && (
                                            <Skeleton variant="rounded" height={40} />
                                        )}
                                        {!selectedTask.parentId && !recurrenceLoading && (
                                            <TaskRecurrencePicker
                                                value={recurrenceDraft}
                                                onChange={handleTaskRecurrenceChange}
                                                disabled={Boolean(selectedTask.optimisticRecurrence)}
                                                showEndDate={false}
                                                showCustomOptions={false}
                                            />
                                        )}
                                    </Box>
                                    {!selectedTask.parentId && (
                                        <Collapse in={recurrenceDraft.recurrenceFrequency !== 'NONE'} timeout={180} unmountOnExit>
                                            <Box sx={{
                                                mt: 1.25,
                                                display: 'grid',
                                                gridTemplateColumns: recurrenceDraft.recurrenceFrequency === 'CUSTOM'
                                                    ? { xs: 'minmax(0, 1fr)', sm: 'minmax(0, 1fr) minmax(0, 1fr)' }
                                                    : 'minmax(0, 1fr)',
                                                gap: 1.25,
                                                alignItems: 'start',
                                            }}>
                                                {recurrenceDraft.recurrenceFrequency === 'CUSTOM' && (
                                                        <TaskRecurrenceCustomOptions
                                                            value={recurrenceDraft}
                                                            onChange={handleTaskRecurrenceChange}
                                                            disabled={Boolean(selectedTask.optimisticRecurrence)}
                                                        />
                                                )}
                                                <AppDateField
                                                    label="Repeat until (optional)"
                                                    value={recurrenceDraft.recurrenceEndDate ?? ''}
                                                    onChange={recurrenceEndDate => handleTaskRecurrenceChange({
                                                        ...recurrenceDraft,
                                                        recurrenceEndDate: recurrenceEndDate || null,
                                                    })}
                                                    disabled={Boolean(selectedTask.optimisticRecurrence)}
                                                />
                                            </Box>
                                        </Collapse>
                                    )}
                                    {recurrenceError && (
                                        <Typography variant="caption" color="error" sx={{ display: 'block', mt: 1 }}>
                                            {recurrenceError}
                                        </Typography>
                                    )}
                                </Box>
                            </LocalizationProvider>

                            <TaskReminderPicker
                                value={taskDraft.reminderMinutesBefore}
                                scheduledAt={taskDraft.scheduledPerformDateTime}
                                disabled={!taskDraft.scheduledPerformDateTime}
                                onChange={reminderMinutesBefore => setTaskDraft(prev => prev
                                    ? { ...prev, reminderMinutesBefore }
                                    : prev)}
                            />
                            {selectedTask.taskSeriesId && (taskDraft.reminderMinutesBefore ?? null)
                                !== (selectedTask.reminderMinutesBefore ?? null) && (
                                <ScopeChoice
                                    label="Apply the new reminder to"
                                    value={taskReminderScope}
                                    onChange={setTaskReminderScope}
                                />
                            )}

                            {selectedTask.tag && (
                                <Typography variant="caption" color="text.secondary" sx={{ textAlign: 'left' }}>
                                    Tag: <strong>{selectedTask.tag}</strong>
                                </Typography>
                            )}

                            {taskSaveError && <Alert severity="error">{taskSaveError}</Alert>}
                        </Box>
                    )}
                </DialogContent>
                <DialogActions sx={{ justifyContent: 'space-between' }}>
                    <Button
                        color="error"
                        onClick={event => {
                            setTaskDeleteError(null);
                            if (selectedTask?.taskSeriesId) {
                                setTaskDeleteMenuAnchor(event.currentTarget);
                            } else {
                                openTaskDeleteConfirmation('series', event.currentTarget);
                            }
                        }}
                        disabled={taskSaving || taskDeleting || Boolean(selectedTask?.optimisticRecurrence)}
                    >
                        Delete
                    </Button>
                    <Stack direction="row" spacing={1}>
                        <Button onClick={closeTaskDialog} disabled={taskDeleting}>Cancel</Button>
                        <Button
                            variant="contained"
                            onClick={() => void handleTaskSave()}
                            disabled={taskSaving || taskDeleting || Boolean(selectedTask?.optimisticRecurrence)
                                || !(taskDraft?.name ?? '').trim()}
                        >
                            {taskSaving ? 'Saving…' : 'Save'}
                        </Button>
                    </Stack>
                </DialogActions>
            </CompactPopover>

            <Menu
                anchorEl={taskDeleteMenuAnchor}
                open={Boolean(taskDeleteMenuAnchor)}
                onClose={() => setTaskDeleteMenuAnchor(null)}
            >
                <MenuItem
                    onClick={() => {
                        setTaskDeleteMenuAnchor(null);
                        openTaskDeleteConfirmation('occurrence', taskDeleteMenuAnchor);
                    }}
                >
                    This occurrence
                </MenuItem>
                <MenuItem
                    onClick={() => {
                        setTaskDeleteMenuAnchor(null);
                        openTaskDeleteConfirmation('future', taskDeleteMenuAnchor);
                    }}
                >
                    Future occurrences
                </MenuItem>
                <MenuItem
                    onClick={() => {
                        setTaskDeleteMenuAnchor(null);
                        openTaskDeleteConfirmation('series', taskDeleteMenuAnchor);
                    }}
                >
                    All occurrences
                </MenuItem>
            </Menu>

            <Menu
                anchorEl={taskPriorityScopeRequest?.anchorEl}
                open={Boolean(taskPriorityScopeRequest)}
                onClose={() => setTaskPriorityScopeRequest(null)}
                MenuListProps={{ dense: true }}
            >
                <MenuItem onClick={() => chooseTaskPriorityScope('occurrence')}>
                    This occurrence
                </MenuItem>
                <MenuItem onClick={() => chooseTaskPriorityScope('series')}>
                    All occurrences
                </MenuItem>
            </Menu>

            <Menu
                anchorEl={taskCalendarScopeRequest?.anchorEl}
                open={Boolean(taskCalendarScopeRequest)}
                onClose={() => setTaskCalendarScopeRequest(null)}
                MenuListProps={{ dense: true, disablePadding: true }}
            >
                <MenuItem onClick={() => chooseTaskCalendarScope('occurrence')}>
                    This occurrence
                </MenuItem>
                <MenuItem onClick={() => chooseTaskCalendarScope('series')}>
                    All occurrences
                </MenuItem>
            </Menu>

            <CompactPopover
                open={taskDeleteConfirmationOpen}
                onClose={() => !taskDeleting && setTaskDeleteConfirmationOpen(false)}
                anchorPosition={taskDeleteAnchorPosition ?? undefined}
                fullWidth={false}
                maxWidth={false}
                compactConfirmation
                slotProps={{
                    paper: {
                        sx: {
                            width: 'min(calc(100vw - 24px), 280px)',
                            maxWidth: 'min(calc(100vw - 24px), 280px)',
                            borderRadius: 1.5,
                        },
                    },
                }}
            >
                <DialogTitle sx={{ px: 1.5, pt: 1.25, pb: 0.5, fontSize: '0.9rem', lineHeight: 1.3 }}>
                    {taskDeleteScope === 'occurrence'
                        ? 'Delete this occurrence?'
                        : taskDeleteScope === 'future'
                            ? 'Delete future occurrences?'
                        : selectedTask?.taskSeriesId ? 'Delete task series?' : 'Delete task?'}
                </DialogTitle>
                <DialogContent sx={{ px: 1.5, py: 0.5 }}>
                    <DialogContentText sx={{ fontSize: '0.8rem', lineHeight: 1.4 }}>
                        {taskDeleteScope === 'occurrence'
                            ? `Delete “${selectedTask?.name ?? 'this task'}” from this date? This occurrence will be removed from your calendar.`
                            : taskDeleteScope === 'future'
                                ? `Delete occurrences of “${selectedTask?.name ?? 'this task'}” after this date? This occurrence will remain.`
                            : selectedTask?.taskSeriesId
                            ? `Delete “${selectedTask.name}” and all occurrences in its series?`
                            : `Delete “${selectedTask?.name ?? 'this task'}” and its subtasks?`}
                    </DialogContentText>
                    {taskDeleteError && <Alert severity="error" sx={{ mt: 1 }}>{taskDeleteError}</Alert>}
                </DialogContent>
                <DialogActions sx={{ px: 1.25, pt: 0.5, pb: 1, gap: 0.5 }}>
                    <Button size="small" onClick={() => setTaskDeleteConfirmationOpen(false)} disabled={taskDeleting}>
                        Keep task
                    </Button>
                    <Button size="small" color="error" variant="contained" onClick={() => void handleTaskDelete()} disabled={taskDeleting}>
                        {taskDeleting ? 'Deleting…' : 'Delete'}
                    </Button>
                </DialogActions>
            </CompactPopover>

            <Snackbar
                key={templateFeedback?.id}
                open={templateFeedback !== null}
                autoHideDuration={templateFeedback?.applications.length ? 7000 : 4500}
                onClose={(_, reason) => {
                    if (reason !== 'clickaway' && !templateFeedback?.undoing) setTemplateFeedback(null);
                }}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                sx={{
                    right: { xs: 12, sm: 28 },
                    bottom: { xs: 12, sm: 28 },
                }}
            >
                {templateFeedback ? (
                    <Alert
                        severity={templateFeedback.severity}
                        variant="outlined"
                        icon={<InfoOutlinedIcon fontSize="small" />}
                        action={templateFeedback.applications.length > 0 ? (
                            <Button
                                size="small"
                                color="inherit"
                                startIcon={<ReplayIcon fontSize="small" />}
                                onClick={() => void undoTemplateApplication()}
                                disabled={templateFeedback.undoing}
                                sx={{ whiteSpace: 'nowrap' }}
                            >
                                {templateFeedback.undoing ? 'Undoing…' : 'Undo'}
                            </Button>
                        ) : undefined}
                        onClose={() => {
                            if (!templateFeedback.undoing) setTemplateFeedback(null);
                        }}
                        sx={{
                            minWidth: 260,
                            maxWidth: 'calc(100vw - 48px)',
                            alignItems: 'center',
                            backgroundColor: 'background.paper',
                            '& .MuiAlert-message': {
                                minWidth: 0,
                            },
                            '& .MuiAlert-action': {
                                alignSelf: 'center',
                                m: 0,
                                ml: 1,
                            },
                        }}
                    >
                        {templateFeedback.message}
                    </Alert>
                ) : undefined}
            </Snackbar>
            <Snackbar
                open={taskCreationError !== null}
                autoHideDuration={4500}
                onClose={(_, reason) => {
                    if (reason !== 'clickaway') setTaskCreationError(null);
                }}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                sx={{ right: { xs: 12, sm: 28 }, bottom: { xs: 12, sm: 28 } }}
            >
                {taskCreationError ? (
                    <Alert
                        severity="error"
                        variant="outlined"
                        onClose={() => setTaskCreationError(null)}
                        sx={{ backgroundColor: 'background.paper' }}
                    >
                        {taskCreationError}
                    </Alert>
                ) : undefined}
            </Snackbar>
            <Snackbar
                open={eventExportNotice !== null}
                autoHideDuration={4000}
                onClose={(_, reason) => {
                    if (reason !== 'clickaway') setEventExportNotice(null);
                }}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                sx={{ right: { xs: 12, sm: 28 }, bottom: { xs: 12, sm: 28 } }}
            >
                {eventExportNotice ? (
                    <Alert
                        severity={eventExportNotice}
                        variant="outlined"
                        onClose={() => setEventExportNotice(null)}
                        sx={{ backgroundColor: 'background.paper' }}
                    >
                        {eventExportNotice === 'success'
                            ? 'Calendar events exported.'
                            : 'Could not export calendar events. Try again.'}
                    </Alert>
                ) : undefined}
            </Snackbar>
        </>
    );
}
