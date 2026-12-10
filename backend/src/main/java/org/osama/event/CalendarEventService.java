package org.osama.event;

import org.osama.activity.ActivityService;
import org.osama.recurrence.RecurrenceDays;
import org.osama.task.Task;
import org.osama.task.TaskRepository;
import lombok.extern.slf4j.Slf4j;
import org.osama.calendar.CalendarService;
import org.osama.exceptions.ResourceNotFoundException;
import org.osama.reminder.Reminder;
import org.osama.reminder.ReminderRepository;
import org.osama.user.User;
import org.osama.user.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.DayOfWeek;
import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@Slf4j
public class CalendarEventService {
    public static final int DEFAULT_REMINDER_MINUTES = 24 * 60;
    private static final int MAX_REMINDER_MINUTES = 8 * 7 * 24 * 60;
    private static final long MISSED_REMINDER_MARKER_AGE_SECONDS = 120;

    private final CalendarEventRepository eventRepository;
    private final CalendarEventCancellationRepository cancellationRepository;
    private final CalendarEventOccurrenceReminderRepository occurrenceReminderRepository;
    private final RepeatingEventReminderPlanner reminderPlanner;
    private final ReminderRepository reminderRepository;
    private final CalendarEventReminderService eventReminderService;
    private final UserRepository userRepository;
    private final CalendarService calendarService;
    private final CalendarEventIcsExporter icsExporter;
    private final ActivityService activityService;
    private final TaskRepository taskRepository;

    public CalendarEventService(CalendarEventRepository eventRepository,
                                CalendarEventCancellationRepository cancellationRepository,
                                ReminderRepository reminderRepository,
                                CalendarEventReminderService eventReminderService,
                                UserRepository userRepository,
                                CalendarService calendarService,
                                CalendarEventIcsExporter icsExporter,
                                ActivityService activityService,
                                TaskRepository taskRepository,
                                CalendarEventOccurrenceReminderRepository occurrenceReminderRepository,
                                RepeatingEventReminderPlanner reminderPlanner) {
        this.reminderPlanner = reminderPlanner;
        this.occurrenceReminderRepository = occurrenceReminderRepository;
        this.eventRepository = eventRepository;
        this.cancellationRepository = cancellationRepository;
        this.reminderRepository = reminderRepository;
        this.eventReminderService = eventReminderService;
        this.userRepository = userRepository;
        this.calendarService = calendarService;
        this.icsExporter = icsExporter;
        this.activityService = activityService;
        this.taskRepository = taskRepository;
    }

    @Transactional(readOnly = true)
    public List<CalendarEventResponse> getEvents(String userId) {
        List<CalendarEvent> events = eventRepository.findAllByUserIdOrderByStartDateAscStartTimeAsc(userId);
        if (events.isEmpty()) return List.of();

        List<String> eventIds = events.stream().map(CalendarEvent::getId).toList();
        List<String> localEventIds = events.stream()
                .filter(event -> event.getSourceId() == null)
                .map(CalendarEvent::getId)
                .toList();
        Map<String, Integer> reminderMinutes = reminderRepository.findAllByEventIdIn(eventIds).stream()
                .collect(Collectors.toMap(Reminder::getEventId, Reminder::getMinutesBefore));
        Map<String, List<CalendarEventCancellation>> overrides = localEventIds.isEmpty()
                ? Map.of()
                : cancellationRepository.findAllByEventIdInOrderByOccurrenceKeyAsc(localEventIds).stream()
                        .collect(Collectors.groupingBy(CalendarEventCancellation::getEventId));

        Map<String, List<CalendarEventOccurrenceReminder>> occurrenceReminders = localEventIds.isEmpty()
                ? Map.of()
                : occurrenceReminderRepository.findAllByEventIdIn(localEventIds).stream()
                        .collect(Collectors.groupingBy(CalendarEventOccurrenceReminder::getEventId));

        return events.stream()
                .map(event -> toResponse(event, reminderMinutes.get(event.getId()),
                        overrides.getOrDefault(event.getId(), List.of()),
                        occurrenceReminders.getOrDefault(event.getId(), List.of())))
                .toList();
    }

    @Transactional(readOnly = true)
    public String exportEventsIcs(String userId) {
        return icsExporter.export(getEvents(userId));
    }

    @Transactional
    public CalendarEventResponse createEvent(CalendarEventRequest request, String userId) {
        User user = userRepository.findUserById(userId)
                .orElseThrow(() -> new IllegalArgumentException("User not found: " + userId));
        CalendarEvent event = new CalendarEvent();
        event.setId(UUID.randomUUID().toString());
        event.setUser(user);
        event.setCalendarId(calendarService.resolveCalendarId(request.getCalendarId(), userId));
        event.setActivityId(activityService.resolveActivityId(request.getActivityId(), userId));
        event.setTaskId(resolveTaskId(request.getTaskId(), userId));
        applyRequest(event, request);
        CalendarEvent saved = eventRepository.save(event);
        Integer reminderMinutes = reminderMinutesForEvent(request, saved);
        eventReminderService.replaceReminder(saved, reminderMinutes, user);
        log.info("Calendar event created: userId={} eventId={} allDay={} status={} reminderMinutesBefore={}",
                userId, saved.getId(), saved.isAllDay(), saved.getStatus(), reminderMinutes);
        return toResponse(saved);
    }

    @Transactional
    public CalendarEventResponse updateEvent(String eventId, CalendarEventRequest request, String userId) {
        CalendarEvent event = eventRepository.findByIdAndUserId(eventId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Calendar event not found: " + eventId));
        ensureLocalEvent(event);
        if (request.getCalendarId() != null && !request.getCalendarId().isBlank()) {
            event.setCalendarId(calendarService.resolveCalendarId(request.getCalendarId(), userId));
        }
        if (request.isActivityIdPresent()) {
            event.setActivityId(activityService.resolveActivityId(request.getActivityId(), userId));
        }
        if (request.isTaskIdPresent()) {
            event.setTaskId(resolveTaskId(request.getTaskId(), userId));
        }
        RepeatingEventReminderPlanner.SeriesStart before = event.getRecurrenceFrequency() == RecurrenceFrequency.NONE
                ? null
                : reminderPlanner.seriesStart(event);
        applyRequest(event, request);
        CalendarEvent saved = eventRepository.save(event);
        carryOccurrenceReminders(saved, before);
        Integer reminderMinutes = reminderMinutesForEvent(request, saved);
        eventReminderService.replaceReminder(saved, reminderMinutes, event.getUser());
        log.info("Calendar event updated: userId={} eventId={} allDay={} status={} reminderMinutesBefore={}",
                userId, eventId, saved.isAllDay(), saved.getStatus(), reminderMinutes);
        return toResponse(saved);
    }

    @Transactional
    public void deleteEvent(String eventId, String userId) {
        CalendarEvent event = eventRepository.findByIdAndUserId(eventId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Calendar event not found: " + eventId));
        ensureLocalEvent(event);
        cancellationRepository.deleteAllByEventId(eventId);
        cancellationRepository.flush();
        occurrenceReminderRepository.deleteAllByEventId(eventId);
        reminderRepository.findByEventId(eventId).ifPresent(reminderRepository::delete);
        reminderRepository.flush();
        eventRepository.delete(event);
        log.info("Calendar event deleted: userId={} eventId={}", userId, eventId);
    }

    /**
     * Sets the reminder of an imported event, or of a repeating local one: `SERIES` for every date,
     * otherwise only for the date named by `occurrenceKey`.
     */
    @Transactional
    public List<CalendarEventResponse> updateEventReminder(
            String eventId, Integer minutesBefore, CalendarEventReminderScope scope, String occurrenceKey,
            String userId
    ) {
        CalendarEvent local = eventRepository.findByIdAndUserId(eventId, userId)
                .filter(candidate -> candidate.getSourceId() == null)
                .orElse(null);
        if (local != null) {
            setRepeatingEventReminder(local, minutesBefore, scope, occurrenceKey);
            return List.of(toResponse(local));
        }
        CalendarEvent event = eventRepository.findByIdAndUserId(eventId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Calendar event not found: " + eventId));
        List<CalendarEvent> affectedEvents = eventReminderService
                .setImportedEventReminder(event, minutesBefore, scope, userId);
        log.info("Imported calendar event reminder updated: userId={} eventId={} scope={} minutesBefore={} affectedEventCount={}",
                userId, eventId, scope == null ? CalendarEventReminderScope.EVENT : scope,
                minutesBefore, affectedEvents.size());
        return affectedEvents.stream().map(this::toResponse).toList();
    }

    /** Dates are keyed by their start, so per-date reminders follow a series that moved. */
    private void carryOccurrenceReminders(CalendarEvent event, RepeatingEventReminderPlanner.SeriesStart before) {
        if (event.getRecurrenceFrequency() == RecurrenceFrequency.NONE) {
            occurrenceReminderRepository.deleteAllByEventId(event.getId());
            return;
        }
        if (before == null || before.equals(reminderPlanner.seriesStart(event))) return;
        List<CalendarEventOccurrenceReminder> old = occurrenceReminderRepository.findAllByEventId(event.getId());
        if (old.isEmpty()) return;
        List<CalendarEventOccurrenceReminder> moved = old.stream().map(reminder -> {
            CalendarEventOccurrenceReminder copy = newOccurrenceReminder(
                    event, reminderPlanner.movedKey(event, before, reminder.getOccurrenceKey()));
            copy.setMinutesBefore(reminder.getMinutesBefore());
            return copy;
        }).toList();
        // The old keys go first: a moved date may take the key another one had.
        occurrenceReminderRepository.deleteAll(old);
        occurrenceReminderRepository.flush();
        occurrenceReminderRepository.saveAll(moved);
    }

    private void setRepeatingEventReminder(CalendarEvent event, Integer minutesBefore,
                                           CalendarEventReminderScope scope, String requestedOccurrenceKey) {
        ensureRepeatingEvent(event);
        validateReminderMinutes(minutesBefore);
        if (scope == CalendarEventReminderScope.SERIES) {
            occurrenceReminderRepository.deleteAllByEventId(event.getId());
            occurrenceReminderRepository.flush();
            eventReminderService.replaceReminder(event, minutesBefore, event.getUser());
        } else {
            String occurrenceKey = reminderPlanner.dateKey(event, normalizeOccurrenceKey(requestedOccurrenceKey));
            CalendarEventOccurrenceReminder override = occurrenceReminderRepository
                    .findByEventIdAndOccurrenceKey(event.getId(), occurrenceKey)
                    .orElseGet(() -> newOccurrenceReminder(event, occurrenceKey));
            override.setMinutesBefore(minutesBefore);
            occurrenceReminderRepository.saveAndFlush(override);
            eventReminderService.rescheduleRepeating(event, event.getUser());
        }
        log.info("Calendar event reminder updated: userId={} eventId={} scope={} occurrenceKey={} minutesBefore={}",
                event.getUserId(), event.getId(), scope, requestedOccurrenceKey, minutesBefore);
    }

    private CalendarEventOccurrenceReminder newOccurrenceReminder(CalendarEvent event, String occurrenceKey) {
        CalendarEventOccurrenceReminder created = new CalendarEventOccurrenceReminder();
        created.setId(UUID.randomUUID().toString());
        created.setEventId(event.getId());
        created.setOccurrenceKey(occurrenceKey);
        return created;
    }

    @Transactional
    public CalendarEventResponse cancelEventOccurrence(String eventId, CalendarEventOccurrenceRequest request,
                                                        String userId) {
        CalendarEvent event = findEvent(eventId, userId);
        ensureRepeatingEvent(event);

        String occurrenceKey = normalizeOccurrenceKey(request);
        saveOccurrenceOverride(event, occurrenceKey, CalendarEventStatus.CANCELLED, false);
        log.info("Calendar event occurrence cancelled: userId={} eventId={} occurrenceKey={}",
                userId, eventId, occurrenceKey);
        return toResponse(event);
    }

    @Transactional
    public CalendarEventResponse updateEventOccurrenceStatus(String eventId, CalendarEventOccurrenceRequest request,
                                                               String userId) {
        CalendarEvent event = findEvent(eventId, userId);
        ensureRepeatingEvent(event);
        if (request == null || request.getStatus() == null) {
            throw new IllegalArgumentException("An event occurrence status is required.");
        }

        String occurrenceKey = normalizeOccurrenceKey(request);
        if (request.getStatus() == event.getStatus()) {
            cancellationRepository.findByEventIdAndOccurrenceKey(eventId, occurrenceKey)
                    .ifPresent(cancellationRepository::delete);
        } else {
            saveOccurrenceOverride(event, occurrenceKey, request.getStatus(), false);
        }
        log.info("Calendar event occurrence status updated: userId={} eventId={} occurrenceKey={} status={}",
                userId, eventId, occurrenceKey, request.getStatus());
        return toResponse(event);
    }

    @Transactional
    public CalendarEventResponse moveEventOccurrence(String eventId, CalendarEventOccurrenceRequest request,
                                                     String userId) {
        CalendarEvent event = findEvent(eventId, userId);
        ensureRepeatingEvent(event);
        String occurrenceKey = normalizeOccurrenceKey(request);
        validateOccurrenceMove(event, request);

        CalendarEventCancellation override = findOrCreateOccurrenceOverride(event, occurrenceKey);
        if (event.isAllDay()) {
            override.setOverrideStartDate(request.getStartDate());
            override.setOverrideEndDate(request.getEndDate());
            override.setOverrideStartTime(null);
            override.setOverrideEndTime(null);
        } else {
            override.setOverrideStartDate(null);
            override.setOverrideEndDate(null);
            override.setOverrideStartTime(request.getStartTime());
            override.setOverrideEndTime(request.getEndTime());
        }
        cancellationRepository.save(override);
        rescheduleMovedOccurrenceReminder(event, occurrenceKey, override);
        log.info("Calendar event occurrence moved: userId={} eventId={} occurrenceKey={} allDay={} startDate={} startTime={}",
                userId, eventId, occurrenceKey, event.isAllDay(), request.getStartDate(), request.getStartTime());
        return toResponse(event);
    }

    @Transactional
    public CalendarEventResponse deleteEventOccurrence(String eventId, CalendarEventOccurrenceRequest request,
                                                        String userId) {
        CalendarEvent event = findEvent(eventId, userId);
        ensureRepeatingEvent(event);

        String occurrenceKey = normalizeOccurrenceKey(request);
        saveOccurrenceOverride(event, occurrenceKey, CalendarEventStatus.CANCELLED, true);
        log.info("Calendar event occurrence deleted: userId={} eventId={} occurrenceKey={}",
                userId, eventId, occurrenceKey);
        return toResponse(event);
    }

    @Transactional
    public CalendarEventFutureDeletionResponse deleteFutureOccurrences(
            String eventId, CalendarEventOccurrenceRequest request, String userId
    ) {
        CalendarEvent event = findEvent(eventId, userId);
        ensureRepeatingEvent(event);

        String occurrenceKey = normalizeOccurrenceKey(request);
        LocalDate boundary = occurrenceDate(event, occurrenceKey);
        LocalDate seriesStart = event.isAllDay()
                ? event.getStartDate()
                : event.getStartTime().atZone(ZoneId.of(event.getTimeZone())).toLocalDate();
        if (boundary.isBefore(seriesStart)) {
            throw new IllegalArgumentException("The selected occurrence is outside the recurring event.");
        }

        event.setRecurrenceEndDate(boundary);
        CalendarEvent saved = eventRepository.save(event);
        List<CalendarEventCancellation> futureOverrides = cancellationRepository
                .findAllByEventIdOrderByOccurrenceKeyAsc(eventId).stream()
                .filter(override -> occurrenceDate(event, override.getOccurrenceKey()).isAfter(boundary))
                .toList();
        if (!futureOverrides.isEmpty()) {
            cancellationRepository.deleteAll(futureOverrides);
            cancellationRepository.flush();
        }
        reminderRepository.findByEventId(eventId)
                .filter(reminder -> reminder.getEventOccurrenceStart() != null
                        && occurrenceDate(event, eventOccurrenceKey(event, reminder.getEventOccurrenceStart()))
                        .isAfter(boundary))
                .ifPresent(reminder -> {
                    reminderRepository.delete(reminder);
                    reminderRepository.flush();
                });
        log.info("Future calendar event occurrences deleted: userId={} eventId={} occurrenceKey={} recurrenceEndDate={} deletedOverrideCount={}",
                userId, eventId, occurrenceKey, saved.getRecurrenceEndDate(), futureOverrides.size());
        return new CalendarEventFutureDeletionResponse(false, toResponse(saved));
    }

    @Transactional
    public CalendarEventResponse restoreEventOccurrence(String eventId, String requestedOccurrenceKey, String userId) {
        CalendarEvent event = findEvent(eventId, userId);
        ensureRepeatingEvent(event);

        String occurrenceKey = normalizeOccurrenceKey(requestedOccurrenceKey);
        cancellationRepository.findByEventIdAndOccurrenceKey(eventId, occurrenceKey)
                .ifPresent(cancellationRepository::delete);
        log.info("Calendar event occurrence restored: userId={} eventId={} occurrenceKey={}",
                userId, eventId, occurrenceKey);
        return toResponse(event);
    }

    private CalendarEvent findEvent(String eventId, String userId) {
        CalendarEvent event = eventRepository.findByIdAndUserId(eventId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Calendar event not found: " + eventId));
        ensureLocalEvent(event);
        return event;
    }

    private void ensureLocalEvent(CalendarEvent event) {
        if (event.getSourceId() != null) {
            throw new IllegalArgumentException("Imported events are read only.");
        }
    }

    private void ensureRepeatingEvent(CalendarEvent event) {
        if (event.getRecurrenceFrequency() == RecurrenceFrequency.NONE) {
            throw new IllegalArgumentException("Only a repeating event has individual occurrences.");
        }
    }

    private void saveOccurrenceOverride(CalendarEvent event, String occurrenceKey,
                                        CalendarEventStatus status, boolean deleted) {
        CalendarEventCancellation override = findOrCreateOccurrenceOverride(event, occurrenceKey);
        override.setOccurrenceStatus(status);
        override.setDeleted(deleted);
        cancellationRepository.save(override);
    }

    private CalendarEventCancellation findOrCreateOccurrenceOverride(CalendarEvent event, String occurrenceKey) {
        return cancellationRepository.findByEventIdAndOccurrenceKey(event.getId(), occurrenceKey)
                .orElseGet(() -> {
                    CalendarEventCancellation created = new CalendarEventCancellation();
                    created.setId(UUID.randomUUID().toString());
                    created.setEvent(event);
                    created.setOccurrenceKey(occurrenceKey);
                    created.setOccurrenceStatus(event.getStatus());
                    return created;
                });
    }

    private void rescheduleMovedOccurrenceReminder(CalendarEvent event, String occurrenceKey,
                                                   CalendarEventCancellation override) {
        reminderRepository.findByEventId(event.getId())
                .filter(reminder -> occurrenceKey.equals(eventOccurrenceKey(event, reminder.getEventOccurrenceStart())))
                .ifPresent(reminder -> {
                    Instant movedStart = movedOccurrenceStart(event, override);
                    Instant now = Instant.now();
                    Instant reminderAt = movedStart.minusSeconds(reminder.getMinutesBefore() * 60L);
                    if (!movedStart.isAfter(now) || !reminderAt.isAfter(now)) {
                        reminder.setDateTime(now.minusSeconds(MISSED_REMINDER_MARKER_AGE_SECONDS));
                    } else {
                        reminder.setDateTime(reminderAt);
                    }
                    reminder.setDispatchedAt(null);
                    reminder.setAcknowledgedAt(null);
                    reminderRepository.save(reminder);
                    log.info("Calendar event reminder rescheduled for moved occurrence: eventId={} occurrenceKey={} scheduledAt={}",
                            event.getId(), occurrenceKey, reminder.getDateTime());
                });
    }

    private Instant movedOccurrenceStart(CalendarEvent event, CalendarEventCancellation override) {
        return event.isAllDay()
                ? override.getOverrideStartDate().atStartOfDay(ZoneId.of(event.getTimeZone())).toInstant()
                : override.getOverrideStartTime();
    }

    private String eventOccurrenceKey(CalendarEvent event, Instant occurrenceStart) {
        if (occurrenceStart == null) return null;
        return event.isAllDay()
                ? "date:" + occurrenceStart.atZone(ZoneId.of(event.getTimeZone())).toLocalDate()
                : "instant:" + occurrenceStart;
    }

    private void validateOccurrenceMove(CalendarEvent event, CalendarEventOccurrenceRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("An event occurrence is required.");
        }
        if (event.isAllDay()) {
            if (request.getStartDate() == null || request.getEndDate() == null
                    || request.getEndDate().isBefore(request.getStartDate())
                    || request.getStartTime() != null || request.getEndTime() != null) {
                throw new IllegalArgumentException("An all-day occurrence needs a valid start and finish date.");
            }
            return;
        }
        if (request.getStartTime() == null || request.getEndTime() == null
                || !request.getEndTime().isAfter(request.getStartTime())
                || request.getStartDate() != null || request.getEndDate() != null) {
            throw new IllegalArgumentException("A timed occurrence needs a valid start and finish time.");
        }
    }

    private void applyRequest(CalendarEvent event, CalendarEventRequest request) {
        String title = request.getTitle() == null ? "" : request.getTitle().trim();
        if (title.isEmpty() || title.length() > 200) {
            throw new IllegalArgumentException("Event title must contain between 1 and 200 characters.");
        }

        String timeZone = request.getTimeZone();
        try {
            ZoneId.of(timeZone == null || timeZone.isBlank() ? "UTC" : timeZone);
        } catch (DateTimeException e) {
            throw new IllegalArgumentException("Event time zone is invalid.", e);
        }

        if (request.isAllDay()) {
            if (request.getStartDate() == null || request.getEndDate() == null
                    || request.getEndDate().isBefore(request.getStartDate())) {
                throw new IllegalArgumentException("An all-day event needs a valid start and finish date.");
            }
        } else if (request.getStartTime() == null || request.getEndTime() == null
                || !request.getEndTime().isAfter(request.getStartTime())) {
            throw new IllegalArgumentException("A timed event needs a finish time after its start time.");
        }

        event.setTitle(title);
        event.setDescription(request.getDescription() == null ? "" : request.getDescription().trim());
        event.setAllDay(request.isAllDay());
        event.setTimeZone(timeZone == null || timeZone.isBlank() ? "UTC" : timeZone);
        event.setStatus(request.getStatus() == null ? CalendarEventStatus.CONFIRMED : request.getStatus());
        event.setStartDate(request.isAllDay() ? request.getStartDate() : null);
        event.setEndDate(request.isAllDay() ? request.getEndDate() : null);
        event.setStartTime(request.isAllDay() ? null : request.getStartTime());
        event.setEndTime(request.isAllDay() ? null : request.getEndTime());

        RecurrenceFrequency recurrenceFrequency = request.getRecurrenceFrequency() == null
                ? RecurrenceFrequency.NONE
                : request.getRecurrenceFrequency();
        LocalDate recurrenceStartDate = request.isAllDay()
                ? request.getStartDate()
                : request.getStartTime().atZone(ZoneId.of(event.getTimeZone())).toLocalDate();
        if (recurrenceFrequency != RecurrenceFrequency.NONE
                && request.getRecurrenceEndDate() != null
                && request.getRecurrenceEndDate().isBefore(recurrenceStartDate)) {
            throw new IllegalArgumentException("A recurring event must end on or after its start date.");
        }
        if (recurrenceFrequency == RecurrenceFrequency.CUSTOM
                && (request.getRecurrenceInterval() == null || request.getRecurrenceInterval() < 1
                || request.getRecurrenceInterval() > 999
                || request.getRecurrenceUnit() == null)) {
            throw new IllegalArgumentException("A custom recurrence needs an interval between 1 and 999 and a unit.");
        }
        event.setRecurrenceFrequency(recurrenceFrequency);
        event.setRecurrenceEndDate(recurrenceFrequency == RecurrenceFrequency.NONE
                ? null
                : request.getRecurrenceEndDate());
        event.setRecurrenceInterval(recurrenceFrequency == RecurrenceFrequency.CUSTOM
                ? request.getRecurrenceInterval()
                : null);
        event.setRecurrenceUnit(recurrenceFrequency == RecurrenceFrequency.CUSTOM
                ? request.getRecurrenceUnit()
                : null);
        event.setRecurrenceDaysOfWeek(recurrenceDaysOfWeek(request, recurrenceFrequency));
    }

    private String recurrenceDaysOfWeek(CalendarEventRequest request, RecurrenceFrequency frequency) {
        List<DayOfWeek> days = request.getRecurrenceDaysOfWeek();
        if (days == null || days.isEmpty()) return null;
        if (frequency != RecurrenceFrequency.CUSTOM || request.getRecurrenceUnit() != RecurrenceUnit.WEEKS) {
            throw new IllegalArgumentException("Selected weekdays require a recurrence counted in weeks.");
        }
        if (days.stream().anyMatch(java.util.Objects::isNull) || days.stream().distinct().count() != days.size()) {
            throw new IllegalArgumentException("Recurrence weekdays must be unique and valid.");
        }
        return RecurrenceDays.encode(days);
    }

    private String normalizeOccurrenceKey(CalendarEventOccurrenceRequest request) {
        if (request == null) {
            throw new IllegalArgumentException("An event occurrence is required.");
        }
        return normalizeOccurrenceKey(request.getOccurrenceKey());
    }

    private String normalizeOccurrenceKey(String value) {
        if (value == null || value.isBlank()) {
            throw new IllegalArgumentException("An event occurrence is required.");
        }
        String occurrenceKey = value.trim();
        try {
            if (occurrenceKey.startsWith("date:")) {
                return "date:" + LocalDate.parse(occurrenceKey.substring("date:".length()));
            }
            if (occurrenceKey.startsWith("instant:")) {
                return "instant:" + Instant.parse(occurrenceKey.substring("instant:".length()));
            }
        } catch (DateTimeException exception) {
            throw new IllegalArgumentException("Event occurrence is invalid.", exception);
        }
        throw new IllegalArgumentException("Event occurrence is invalid.");
    }

    private LocalDate occurrenceDate(CalendarEvent event, String occurrenceKey) {
        if (event.isAllDay()) {
            return LocalDate.parse(occurrenceKey.substring("date:".length()));
        }
        Instant occurrenceStart = Instant.parse(occurrenceKey.substring("instant:".length()));
        return occurrenceStart.atZone(ZoneId.of(event.getTimeZone())).toLocalDate();
    }

    private Integer requestedReminderMinutes(CalendarEventRequest request) {
        Integer minutes = request.getReminderMinutesBefore();
        if (!request.isReminderMinutesBeforePresent()) {
            minutes = DEFAULT_REMINDER_MINUTES;
        }
        validateReminderMinutes(minutes);
        return minutes;
    }

    private void validateReminderMinutes(Integer minutes) {
        if (minutes != null && (minutes < 0 || minutes > MAX_REMINDER_MINUTES)) {
            throw new IllegalArgumentException("Reminder must be between the event start and eight weeks before it.");
        }
    }

    private Integer reminderMinutesForEvent(CalendarEventRequest request, CalendarEvent event) {
        return event.getStatus() == CalendarEventStatus.CANCELLED ? null : requestedReminderMinutes(request);
    }

    private CalendarEventResponse toResponse(CalendarEvent event) {
        Integer reminderMinutes = eventReminderService.minutesBefore(event.getId());
        List<CalendarEventCancellation> occurrenceOverrides = event.getSourceId() == null
                ? cancellationRepository.findAllByEventIdOrderByOccurrenceKeyAsc(event.getId())
                : List.of();
        List<CalendarEventOccurrenceReminder> occurrenceReminders = event.getSourceId() == null
                ? occurrenceReminderRepository.findAllByEventId(event.getId())
                : List.of();
        return toResponse(event, reminderMinutes, occurrenceOverrides, occurrenceReminders);
    }

    private String resolveTaskId(String taskId, String userId) {
        if (taskId == null || taskId.isBlank()) return null;
        return taskRepository.findTaskByTaskIdAndUserId(taskId, userId)
                .map(Task::getTaskId)
                .orElseThrow(() -> new ResourceNotFoundException("Task not found: " + taskId));
    }

    private CalendarEventResponse toResponse(CalendarEvent event, Integer storedReminderMinutes,
                                             List<CalendarEventCancellation> occurrenceOverrides,
                                             List<CalendarEventOccurrenceReminder> occurrenceReminders) {
        // A repeating event's pending reminder may be one date's own, so the series one comes from the event.
        Integer reminderMinutes = event.getSourceId() == null
                && event.getRecurrenceFrequency() != RecurrenceFrequency.NONE
                ? event.getReminderMinutesBefore()
                : storedReminderMinutes;
        if (event.getSourceId() != null) {
            return new CalendarEventResponse(event.getId(), event.getTitle(), event.getDescription(),
                    event.isAllDay(), event.getStartDate(), event.getEndDate(), event.getStartTime(),
                    event.getEndTime(), event.getTimeZone(), event.getStatus(), event.getRecurrenceFrequency(),
                    null, null, null, List.of(), List.of(), List.of(), reminderMinutes,
                    event.getCreatedAt(), event.getUpdatedAt(), event.getCalendarId(), event.getSourceId(), event.getActivityId(), event.getTaskId(), List.of());
        }
        return new CalendarEventResponse(event.getId(), event.getTitle(), event.getDescription(),
                event.isAllDay(), event.getStartDate(), event.getEndDate(), event.getStartTime(),
                event.getEndTime(), event.getTimeZone(), event.getStatus(), event.getRecurrenceFrequency(),
                event.getRecurrenceEndDate(), event.getRecurrenceInterval(), event.getRecurrenceUnit(),
                RecurrenceDays.decode(event.getRecurrenceDaysOfWeek()),
                occurrenceOverrides.stream()
                        .filter(override -> !override.isDeleted()
                                && override.getOccurrenceStatus() == CalendarEventStatus.CANCELLED)
                        .map(CalendarEventCancellation::getOccurrenceKey)
                        .toList(),
                occurrenceOverrides.stream()
                        .map(override -> new CalendarEventOccurrenceResponse(
                                override.getOccurrenceKey(), override.getOccurrenceStatus(), override.isDeleted(),
                                override.getOverrideStartDate(), override.getOverrideEndDate(),
                                override.getOverrideStartTime(), override.getOverrideEndTime()))
                        .toList(),
                reminderMinutes,
                event.getCreatedAt(), event.getUpdatedAt(), event.getCalendarId(), event.getSourceId(), event.getActivityId(), event.getTaskId(),
                occurrenceReminders.stream()
                        .map(reminder -> new CalendarEventOccurrenceReminderResponse(
                                reminder.getOccurrenceKey(), reminder.getMinutesBefore()))
                        .toList());
    }
}
