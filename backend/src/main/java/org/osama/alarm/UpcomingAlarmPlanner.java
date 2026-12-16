package org.osama.alarm;

import org.osama.evening.EveningAnswer;
import org.osama.evening.EveningPreference;
import org.osama.evening.EveningPreferenceRepository;
import org.osama.evening.EveningRepository;
import org.osama.event.CalendarEvent;
import org.osama.event.CalendarEventRepository;
import org.osama.event.CalendarEventStatus;
import org.osama.event.RepeatingEventReminderPlanner;
import org.osama.recurrence.RecurrenceDays;
import org.osama.reminder.NotificationType;
import org.osama.reminder.Reminder;
import org.osama.reminder.ReminderRepository;
import org.osama.task.Task;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Expands everything that will ring for a user over the next few days, so a device can schedule it locally and
 * ring offline. Task alarms come from their reminder rows (series occurrences are materialized), repeating events
 * from {@link RepeatingEventReminderPlanner}, escalations from both, and the evening's alarms from its schedule.
 * Alarms dismissed, skipped or whose reminder was opened are left out.
 */
@Service
public class UpcomingAlarmPlanner {
    static final int MAX_DAYS = 7;
    // A reminder this old can still escalate, so the search looks back this far.
    private static final Duration ESCALATION_LOOKBACK = Duration.ofMinutes(AlarmSettingService.MAX_ESCALATE_AFTER_MINUTES);
    private static final Duration HANDLED_MEMORY = Duration.ofDays(14);
    private static final int MAX_OCCURRENCES_PER_EVENT = 200;

    private final ReminderAlarmSettingRepository settings;
    private final AlarmSettingService settingService;
    private final AlarmPreferenceService preferences;
    private final AlarmHandledRepository handled;
    private final ReminderRepository reminders;
    private final CalendarEventRepository events;
    private final RepeatingEventReminderPlanner eventPlanner;
    private final EveningPreferenceRepository eveningPreferences;
    private final EveningRepository evenings;

    public UpcomingAlarmPlanner(ReminderAlarmSettingRepository settings, AlarmSettingService settingService,
                                AlarmPreferenceService preferences, AlarmHandledRepository handled,
                                ReminderRepository reminders, CalendarEventRepository events,
                                RepeatingEventReminderPlanner eventPlanner,
                                EveningPreferenceRepository eveningPreferences, EveningRepository evenings) {
        this.settings = settings;
        this.settingService = settingService;
        this.preferences = preferences;
        this.handled = handled;
        this.reminders = reminders;
        this.events = events;
        this.eventPlanner = eventPlanner;
        this.eveningPreferences = eveningPreferences;
        this.evenings = evenings;
    }

    @Transactional(readOnly = true)
    public UpcomingAlarmsResponse upcoming(String userId, Instant now, int days) {
        Instant until = now.plus(Duration.ofDays(Math.max(1, Math.min(MAX_DAYS, days))));
        AlarmPreference preference = preferences.entity(userId);
        AlarmOptions defaults = preference.options().merge(AlarmOptions.DEFAULTS);
        Set<String> done = handled.findAllByUserIdAndHandledAtAfter(userId, now.minus(HANDLED_MEMORY)).stream()
                .map(AlarmHandled::getAlarmKey).collect(Collectors.toSet());

        List<UpcomingAlarm> alarms = new ArrayList<>();
        Window window = new Window(now, until, defaults);
        addTaskAlarms(userId, window, alarms);
        addEventAlarms(userId, window, alarms);
        addEveningAlarms(userId, preference, window, alarms);

        List<UpcomingAlarm> result = alarms.stream()
                .filter(alarm -> !done.contains(alarm.key()))
                .collect(Collectors.toMap(UpcomingAlarm::key, alarm -> alarm, (first, ignored) -> first))
                .values().stream()
                .sorted(Comparator.comparing(UpcomingAlarm::at).thenComparing(UpcomingAlarm::key))
                .toList();
        return new UpcomingAlarmsResponse(now, until, result);
    }

    /** The key an alarm ringing for this source has, and the one of the escalation of its reminder. */
    static String alarmKey(String sourceKey) {
        return "alarm:" + sourceKey;
    }

    static String escalationKey(String sourceKey) {
        return "escalation:" + sourceKey;
    }

    static String taskSourceKey(String taskId, Instant remindAt) {
        return "task:" + taskId + ":" + remindAt.getEpochSecond();
    }

    static String eventSourceKey(String eventId, Instant occurrenceStart) {
        return "event:" + eventId + ":" + occurrenceStart.getEpochSecond();
    }

    /** The source key of a reminder row, which is how opening its notification stops the escalation. */
    static Optional<String> sourceKeyOf(Reminder reminder) {
        if (reminder.getNotificationType() == NotificationType.TASK_REMINDER && reminder.getTaskId() != null) {
            return Optional.of(taskSourceKey(reminder.getTaskId(), reminder.getDateTime()));
        }
        if (reminder.getNotificationType() == NotificationType.CALENDAR_EVENT && reminder.getEventId() != null) {
            Instant start = reminder.getEventOccurrenceStart() != null ? reminder.getEventOccurrenceStart()
                    : reminder.getDateTime().plusSeconds(reminder.getMinutesBefore() * 60L);
            return Optional.of(eventSourceKey(reminder.getEventId(), start));
        }
        return Optional.empty();
    }

    private record Window(Instant now, Instant until, AlarmOptions defaults) {
        boolean contains(Instant at) {
            return at.isAfter(now) && !at.isAfter(until);
        }
    }

    private void addTaskAlarms(String userId, Window window, List<UpcomingAlarm> alarms) {
        List<Reminder> rows = reminders.findAllByUserIdAndNotificationTypeAndDateTimeBetween(
                userId, NotificationType.TASK_REMINDER, window.now().minus(ESCALATION_LOOKBACK), window.until());
        List<Task> taskList = rows.stream().map(Reminder::getTask).filter(Objects::nonNull)
                .filter(task -> !task.isCompleted() && !task.isSkipped() && task.getScheduledPerformDateTime() != null)
                .distinct().toList();
        Map<String, AlarmSettingDto> effective = AlarmSettingService.effectiveForTasks(settings, taskList, userId);
        for (Reminder row : rows) {
            AlarmSettingDto setting = effective.get(row.getTaskId());
            if (setting == null) continue;
            Task task = row.getTask();
            addFor(setting, window, alarms, taskSourceKey(row.getTaskId(), row.getDateTime()), row.getDateTime(),
                    UpcomingAlarmSource.TASK, task.getName(), "/tasks", task.getTaskId(), null);
        }
    }

    private void addEventAlarms(String userId, Window window, List<UpcomingAlarm> alarms) {
        Set<String> eventIds = new HashSet<>();
        settings.findAllByUserIdAndTargetTypeIn(userId, List.of(AlarmTargetType.EVENT, AlarmTargetType.EVENT_OCCURRENCE))
                .stream().filter(row -> !row.toDto().isPlain()).forEach(row -> eventIds.add(row.getTargetId()));
        if (eventIds.isEmpty()) return;
        Instant since = window.now().minus(ESCALATION_LOOKBACK);
        for (CalendarEvent event : events.findAllById(eventIds)) {
            if (!userId.equals(event.getUserId()) || event.getStatus() == CalendarEventStatus.CANCELLED) continue;
            if (AlarmSettingService.repeatingLocal(event)) {
                addRepeatingEventAlarms(event, since, window, alarms);
                continue;
            }
            reminders.findByEventId(event.getId()).ifPresent(row -> {
                Instant start = row.getEventOccurrenceStart() != null ? row.getEventOccurrenceStart()
                        : row.getDateTime().plusSeconds(row.getMinutesBefore() * 60L);
                addFor(settingService.effectiveForEvent(event, ""), window, alarms,
                        eventSourceKey(event.getId(), start), row.getDateTime(),
                        UpcomingAlarmSource.EVENT, event.getTitle(), "/calendar", null, event.getId());
            });
        }
    }

    private void addRepeatingEventAlarms(CalendarEvent event, Instant since, Window window, List<UpcomingAlarm> alarms) {
        Optional<RepeatingEventReminderPlanner.Planned> next = eventPlanner.first(event, since);
        for (int count = 0; next.isPresent() && count < MAX_OCCURRENCES_PER_EVENT; count++) {
            RepeatingEventReminderPlanner.Planned planned = next.get();
            if (planned.remindAt().isAfter(window.until())) return;
            String key = eventPlanner.occurrenceKey(event, planned.start());
            addFor(settingService.effectiveForEvent(event, key), window, alarms,
                    eventSourceKey(event.getId(), planned.start()), planned.remindAt(),
                    UpcomingAlarmSource.EVENT, event.getTitle(), "/calendar", null, event.getId());
            next = eventPlanner.after(event, planned.start(), planned.minutesBefore(), since);
        }
    }

    private void addFor(AlarmSettingDto setting, Window window, List<UpcomingAlarm> alarms, String sourceKey,
                        Instant remindAt, UpcomingAlarmSource source, String title, String targetUrl,
                        String taskId, String eventId) {
        AlarmOptions options = setting.options() == null ? window.defaults() : setting.options().merge(window.defaults());
        if (setting.kind() == AlarmKind.ALARM) {
            if (window.contains(remindAt)) {
                alarms.add(new UpcomingAlarm(alarmKey(sourceKey), remindAt, source, title,
                        source == UpcomingAlarmSource.TASK ? "Task alarm" : "Event alarm",
                        targetUrl, taskId, eventId, options));
            }
            return;
        }
        if (setting.escalateAfterMinutes() == null) return;
        Instant at = remindAt.plus(Duration.ofMinutes(setting.escalateAfterMinutes()));
        if (window.contains(at)) {
            alarms.add(new UpcomingAlarm(escalationKey(sourceKey), at, UpcomingAlarmSource.ESCALATION, title,
                    "Reminder not opened", targetUrl, taskId, eventId, options));
        }
    }

    private void addEveningAlarms(String userId, AlarmPreference preference, Window window, List<UpcomingAlarm> alarms) {
        if (preference.isWakeEnabled()) {
            ZoneId zone = zone(preference.getTimeZone());
            EveningAlarmTimes.wakeUps(preference.getWakeTime(), RecurrenceDays.decode(preference.getWakeDays()), zone,
                            window.now(), window.until())
                    .forEach(ring -> alarms.add(new UpcomingAlarm("wake:" + ring.date(), ring.at(),
                            UpcomingAlarmSource.WAKE_UP, "Good morning", "Time to get up", "/",
                            null, null, preference.getWakeOptions() == null ? window.defaults()
                                : preference.getWakeOptions().merge(window.defaults()))));
        }
        if (!preference.isBedtimeEnabled()) return;
        EveningPreference evening = eveningPreferences.findById(userId).filter(EveningPreference::isEnabled).orElse(null);
        if (evening == null) return;
        ZoneId zone = zone(evening.getTimeZone());
        EveningAlarmTimes.bedtimes(evening.getBedtime(), RecurrenceDays.decode(preference.getBedtimeDays()), zone,
                        window.now(), window.until()).stream()
                // Answering "out" for the evening silences the night, its bedtime included.
                .filter(ring -> evenings.findByUserIdAndDate(userId, ring.date())
                        .map(entry -> entry.getAnswer() != EveningAnswer.OUT).orElse(true))
                .forEach(ring -> alarms.add(new UpcomingAlarm("bedtime:" + ring.date(), ring.at(),
                        UpcomingAlarmSource.BEDTIME, "Bedtime", "Time to wind down for the night", "/",
                        null, null, preference.getBedtimeOptions() == null ? window.defaults()
                                : preference.getBedtimeOptions().merge(window.defaults()))));
    }

    private static ZoneId zone(String id) {
        return AlarmPreferenceService.zoneOrUtc(id);
    }
}
