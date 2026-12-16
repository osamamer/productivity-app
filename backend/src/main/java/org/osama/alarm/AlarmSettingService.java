package org.osama.alarm;

import lombok.extern.slf4j.Slf4j;
import org.osama.event.CalendarEvent;
import org.osama.event.CalendarEventReminderService;
import org.osama.event.CalendarEventRepository;
import org.osama.event.RecurrenceFrequency;
import org.osama.event.RepeatingEventReminderPlanner;
import org.osama.exceptions.ResourceNotFoundException;
import org.osama.task.Task;
import org.osama.task.TaskRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/** Reads and changes whether a task's or an event's reminder is an alarm, with the same scopes as its reminder. */
@Service
@Slf4j
public class AlarmSettingService {
    static final int MAX_ESCALATE_AFTER_MINUTES = 240;

    private final ReminderAlarmSettingRepository settings;
    private final TaskRepository tasks;
    private final CalendarEventRepository events;
    private final CalendarEventReminderService eventReminders;
    private final RepeatingEventReminderPlanner planner;

    public AlarmSettingService(ReminderAlarmSettingRepository settings, TaskRepository tasks,
                               CalendarEventRepository events, CalendarEventReminderService eventReminders,
                               RepeatingEventReminderPlanner planner) {
        this.settings = settings;
        this.tasks = tasks;
        this.events = events;
        this.eventReminders = eventReminders;
        this.planner = planner;
    }

    @Transactional(readOnly = true)
    public AlarmSettingDto forTask(String taskId, String userId) {
        Task task = task(taskId, userId);
        return effectiveForTasks(List.of(task), userId).getOrDefault(taskId, AlarmSettingDto.PLAIN);
    }

    /** The setting each task's reminder follows: its own, else its series'. Tasks without one are left out. */
    @Transactional(readOnly = true)
    public Map<String, AlarmSettingDto> effectiveForTasks(Collection<Task> taskList, String userId) {
        return effectiveForTasks(settings, taskList, userId);
    }

    static Map<String, AlarmSettingDto> effectiveForTasks(ReminderAlarmSettingRepository settings,
                                                          Collection<Task> taskList, String userId) {
        Map<String, AlarmSettingDto> result = new HashMap<>();
        if (taskList.isEmpty() || userId == null) return result;
        Map<String, AlarmSettingDto> own = byTarget(settings.findAllByUserIdAndTargetTypeAndTargetIdIn(
                userId, AlarmTargetType.TASK, taskList.stream().map(Task::getTaskId).toList()));
        List<String> seriesIds = taskList.stream().map(Task::getTaskSeriesId).filter(Objects::nonNull).distinct().toList();
        Map<String, AlarmSettingDto> series = seriesIds.isEmpty() ? Map.of() : byTarget(settings
                .findAllByUserIdAndTargetTypeAndTargetIdIn(userId, AlarmTargetType.TASK_SERIES, seriesIds));
        for (Task task : taskList) {
            AlarmSettingDto setting = own.containsKey(task.getTaskId()) ? own.get(task.getTaskId())
                    : task.getTaskSeriesId() == null ? null : series.get(task.getTaskSeriesId());
            if (setting != null && !setting.isPlain()) result.put(task.getTaskId(), setting);
        }
        return result;
    }

    @Transactional
    public AlarmSettingDto setForTask(String taskId, AlarmSettingRequest request, String userId) {
        Task task = task(taskId, userId);
        AlarmSettingDto setting = validated(request);
        String seriesId = task.getTaskSeriesId();
        if (request.scope() == AlarmSettingScope.SERIES && seriesId != null) {
            List<String> occurrenceIds = tasks.findAllByTaskSeriesIdAndUserIdOrderBySeriesOccurrenceAtAsc(seriesId, userId)
                    .stream().map(Task::getTaskId).toList();
            if (!occurrenceIds.isEmpty()) settings.deleteTargets(userId, AlarmTargetType.TASK, occurrenceIds);
            save(userId, AlarmTargetType.TASK_SERIES, seriesId, "", setting, setting.isPlain());
        } else {
            // An occurrence of a series keeps an explicit plain setting, so it does not follow an alarm on its series.
            boolean seriesHasOne = seriesId != null && settings.findByUserIdAndTargetTypeAndTargetIdAndOccurrenceKey(
                    userId, AlarmTargetType.TASK_SERIES, seriesId, "").isPresent();
            save(userId, AlarmTargetType.TASK, taskId, "", setting, setting.isPlain() && !seriesHasOne);
        }
        log.info("Task alarm setting changed: userId={} taskId={} scope={} kind={} escalateAfterMinutes={}",
                userId, taskId, request.scope(), setting.kind(), setting.escalateAfterMinutes());
        return forTask(taskId, userId);
    }

    @Transactional(readOnly = true)
    public AlarmSettingDto forEvent(String eventId, String occurrenceKey, String userId) {
        CalendarEvent event = event(eventId, userId);
        String key = repeatingLocal(event) && occurrenceKey != null && !occurrenceKey.isBlank()
                ? planner.dateKey(event, occurrenceKey) : "";
        return effectiveForEvent(event, key);
    }

    /** `occurrenceKey` is a reminder occurrence key of a repeating event, or empty. */
    AlarmSettingDto effectiveForEvent(CalendarEvent event, String occurrenceKey) {
        if (!occurrenceKey.isEmpty()) {
            var own = settings.findByUserIdAndTargetTypeAndTargetIdAndOccurrenceKey(
                    event.getUserId(), AlarmTargetType.EVENT_OCCURRENCE, event.getId(), occurrenceKey);
            if (own.isPresent()) return own.get().toDto();
        }
        return settings.findByUserIdAndTargetTypeAndTargetIdAndOccurrenceKey(
                        event.getUserId(), AlarmTargetType.EVENT, event.getId(), "")
                .map(ReminderAlarmSetting::toDto)
                .orElse(AlarmSettingDto.PLAIN);
    }

    @Transactional
    public AlarmSettingDto setForEvent(String eventId, AlarmSettingRequest request, String userId) {
        CalendarEvent event = event(eventId, userId);
        AlarmSettingDto setting = validated(request);
        boolean wholeSeries = request.scope() == AlarmSettingScope.SERIES;
        String occurrenceKey = "";
        if (repeatingLocal(event)) {
            if (wholeSeries || request.occurrenceKey() == null || request.occurrenceKey().isBlank()) {
                settings.findAllByUserIdAndTargetTypeAndTargetIdIn(userId, AlarmTargetType.EVENT_OCCURRENCE,
                        List.of(eventId)).forEach(settings::delete);
                save(userId, AlarmTargetType.EVENT, eventId, "", setting, setting.isPlain());
            } else {
                occurrenceKey = planner.dateKey(event, request.occurrenceKey());
                boolean seriesHasOne = settings.findByUserIdAndTargetTypeAndTargetIdAndOccurrenceKey(
                        userId, AlarmTargetType.EVENT, eventId, "").isPresent();
                save(userId, AlarmTargetType.EVENT_OCCURRENCE, eventId, occurrenceKey, setting,
                        setting.isPlain() && !seriesHasOne);
            }
        } else {
            List<CalendarEvent> members = wholeSeries && event.getSourceId() != null
                    ? eventReminders.importedSeriesMembers(event, userId) : List.of(event);
            members.forEach(member -> save(userId, AlarmTargetType.EVENT, member.getId(), "", setting, setting.isPlain()));
        }
        log.info("Event alarm setting changed: userId={} eventId={} scope={} kind={} escalateAfterMinutes={}",
                userId, eventId, request.scope(), setting.kind(), setting.escalateAfterMinutes());
        return effectiveForEvent(event, occurrenceKey);
    }

    private void save(String userId, AlarmTargetType type, String targetId, String occurrenceKey,
                      AlarmSettingDto setting, boolean remove) {
        var existing = settings.findByUserIdAndTargetTypeAndTargetIdAndOccurrenceKey(userId, type, targetId, occurrenceKey);
        if (remove) {
            existing.ifPresent(settings::delete);
            return;
        }
        ReminderAlarmSetting row = existing.orElseGet(() -> {
            ReminderAlarmSetting created = new ReminderAlarmSetting();
            created.setId(UUID.randomUUID().toString());
            created.setUserId(userId);
            created.setTargetType(type);
            created.setTargetId(targetId);
            created.setOccurrenceKey(occurrenceKey);
            return created;
        });
        row.setKind(setting.kind());
        row.setEscalateAfterMinutes(setting.escalateAfterMinutes());
        row.setOptions(setting.options());
        settings.save(row);
    }

    private static AlarmSettingDto validated(AlarmSettingRequest request) {
        if (request == null) throw new IllegalArgumentException("An alarm setting is required.");
        AlarmSettingDto setting = request.setting();
        Integer escalate = setting.escalateAfterMinutes();
        if (escalate != null && (escalate < 1 || escalate > MAX_ESCALATE_AFTER_MINUTES)) {
            throw new IllegalArgumentException("Escalation must come between 1 minute and 4 hours after the reminder.");
        }
        return setting;
    }

    private static Map<String, AlarmSettingDto> byTarget(List<ReminderAlarmSetting> rows) {
        Map<String, AlarmSettingDto> result = new HashMap<>();
        rows.forEach(row -> result.put(row.getTargetId(), row.toDto()));
        return result;
    }

    static boolean repeatingLocal(CalendarEvent event) {
        return event.getSourceId() == null && event.getRecurrenceFrequency() != null
                && event.getRecurrenceFrequency() != RecurrenceFrequency.NONE;
    }

    private Task task(String taskId, String userId) {
        return tasks.findTaskByTaskIdAndUserId(taskId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Task not found: " + taskId));
    }

    private CalendarEvent event(String eventId, String userId) {
        return events.findByIdAndUserId(eventId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Calendar event not found: " + eventId));
    }
}
