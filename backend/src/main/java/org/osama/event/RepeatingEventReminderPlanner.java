package org.osama.event;

import org.osama.recurrence.RecurrenceDays;
import org.osama.recurrence.WeekdayRecurrence;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Finds the date of a repeating event whose reminder is due next, honouring moves, cancellations and per-date reminders. */
@Component
public class RepeatingEventReminderPlanner {
    private static final Duration FURTHEST_DATE = Duration.ofDays(10 * 366);
    private static final Duration ZONE_TOLERANCE = Duration.ofHours(2);

    private final CalendarEventCancellationRepository cancellations;
    private final CalendarEventOccurrenceReminderRepository occurrenceReminders;

    public RepeatingEventReminderPlanner(CalendarEventCancellationRepository cancellations,
                                         CalendarEventOccurrenceReminderRepository occurrenceReminders) {
        this.cancellations = cancellations;
        this.occurrenceReminders = occurrenceReminders;
    }

    /** `start` identifies the date in the series; `remindAt` already follows a moved occurrence. */
    public record Planned(Instant start, Instant remindAt, int minutesBefore) {
    }

    public boolean hasOccurrenceReminders(CalendarEvent event) {
        return !occurrenceReminders.findAllByEventId(event.getId()).isEmpty();
    }

    /** Where a series begins, which its dates' keys are counted from. */
    public record SeriesStart(boolean allDay, ZonedDateTime at) {
    }

    public SeriesStart seriesStart(CalendarEvent event) {
        return new SeriesStart(event.isAllDay(), firstStart(event));
    }

    /** The key of the date of the series that `requestedKey` names; a time zone shift of a couple of hours is allowed. */
    public String dateKey(CalendarEvent event, String requestedKey) {
        boolean allDayKey = requestedKey.startsWith("date:");
        if (allDayKey != event.isAllDay()) throw new IllegalArgumentException("Event occurrence is invalid.");
        ZoneId zone = ZoneId.of(event.getTimeZone());
        Instant requested = allDayKey
                ? LocalDate.parse(requestedKey.substring("date:".length())).atStartOfDay(zone).toInstant()
                : Instant.parse(requestedKey.substring("instant:".length()));
        if (requested.isAfter(Instant.now().plus(FURTHEST_DATE))) {
            throw new IllegalArgumentException("That date is too far ahead to set a reminder for.");
        }
        Duration tolerance = allDayKey ? Duration.ZERO : ZONE_TOLERANCE;
        ZonedDateTime occurrence = firstStart(event);
        while (!occurrence.toInstant().isAfter(requested.plus(tolerance))) {
            if (event.getRecurrenceEndDate() != null
                    && occurrence.toLocalDate().isAfter(event.getRecurrenceEndDate())) break;
            if (!occurrence.toInstant().isBefore(requested.minus(tolerance))) {
                return occurrenceKey(event, occurrence.toInstant());
            }
            occurrence = nextOccurrence(event, occurrence, zone);
        }
        throw new IllegalArgumentException("The event does not happen on that date.");
    }

    /** The key a date has after its series moved from `before`: as many days from the start, at the new time. */
    public String movedKey(CalendarEvent event, SeriesStart before, String key) {
        LocalDate oldDate = before.allDay()
                ? LocalDate.parse(key.substring("date:".length()))
                : Instant.parse(key.substring("instant:".length())).atZone(before.at().getZone()).toLocalDate();
        ZonedDateTime start = firstStart(event);
        LocalDate date = oldDate.plusDays(ChronoUnit.DAYS.between(before.at().toLocalDate(), start.toLocalDate()));
        return occurrenceKey(event, ZonedDateTime.of(date, start.toLocalTime(), start.getZone()).toInstant());
    }

    /** The first reminder still ahead of `now`, from the start of the series. */
    public Optional<Planned> first(CalendarEvent event, Instant now) {
        Map<String, CalendarEventCancellation> changes = cancellations
                .findAllByEventIdOrderByOccurrenceKeyAsc(event.getId()).stream()
                .collect(Collectors.toMap(CalendarEventCancellation::getOccurrenceKey, Function.identity()));
        return search(event, firstStart(event), overrides(event), event.getReminderMinutesBefore(), now,
                key -> Optional.ofNullable(changes.get(key)));
    }

    /**
     * The first reminder still ahead of `now` after the date starting at `current`.
     * `previousMinutes` stands in for the series reminder of events without per-date ones.
     */
    public Optional<Planned> after(CalendarEvent event, Instant current, int previousMinutes, Instant now) {
        Map<String, Integer> overrides = overrides(event);
        Integer seriesMinutes = overrides.isEmpty() ? Integer.valueOf(previousMinutes) : event.getReminderMinutesBefore();
        ZoneId zone = ZoneId.of(event.getTimeZone());
        return search(event, nextOccurrence(event, current.atZone(zone), zone), overrides, seriesMinutes, now,
                key -> cancellations.findByEventIdAndOccurrenceKey(event.getId(), key));
    }

    private Optional<Planned> search(CalendarEvent event, ZonedDateTime occurrence, Map<String, Integer> overrides,
                                     Integer seriesMinutes, Instant now,
                                     Function<String, Optional<CalendarEventCancellation>> changeFor) {
        if (event.getStatus() == CalendarEventStatus.CANCELLED) return Optional.empty();
        // Without a series reminder only the dates given their own can have one, so the search ends after the last.
        LocalDate lastWorthChecking = seriesMinutes != null ? null : lastDate(overrides, event);
        if (seriesMinutes == null && lastWorthChecking == null) return Optional.empty();

        ZoneId zone = ZoneId.of(event.getTimeZone());
        while (true) {
            LocalDate date = occurrence.toLocalDate();
            if (event.getRecurrenceEndDate() != null && date.isAfter(event.getRecurrenceEndDate())) {
                return Optional.empty();
            }
            if (lastWorthChecking != null && date.isAfter(lastWorthChecking)) return Optional.empty();

            Instant start = occurrence.toInstant();
            String key = occurrenceKey(event, start);
            Integer minutes = overrides.containsKey(key) ? overrides.get(key) : seriesMinutes;
            if (minutes != null) {
                Optional<CalendarEventCancellation> change = changeFor.apply(key);
                Instant effectiveStart = change.map(moved -> movedStart(event, moved, start)).orElse(start);
                Instant remindAt = effectiveStart.minusSeconds(minutes * 60L);
                if (effectiveStart.isAfter(now) && remindAt.isAfter(now)
                        && !change.map(this::cancels).orElse(false)) {
                    return Optional.of(new Planned(start, remindAt, minutes));
                }
            }
            occurrence = nextOccurrence(event, occurrence, zone);
        }
    }

    private Map<String, Integer> overrides(CalendarEvent event) {
        Map<String, Integer> byKey = new HashMap<>();
        occurrenceReminders.findAllByEventId(event.getId())
                .forEach(reminder -> byKey.put(reminder.getOccurrenceKey(), reminder.getMinutesBefore()));
        return byKey;
    }

    private LocalDate lastDate(Map<String, Integer> overrides, CalendarEvent event) {
        return overrides.entrySet().stream()
                .filter(entry -> entry.getValue() != null)
                .map(entry -> keyDate(event, entry.getKey()))
                .max(LocalDate::compareTo)
                .orElse(null);
    }

    private LocalDate keyDate(CalendarEvent event, String key) {
        return event.isAllDay()
                ? LocalDate.parse(key.substring("date:".length()))
                : Instant.parse(key.substring("instant:".length())).atZone(ZoneId.of(event.getTimeZone())).toLocalDate();
    }

    private ZonedDateTime firstStart(CalendarEvent event) {
        ZoneId zone = ZoneId.of(event.getTimeZone());
        return event.isAllDay()
                ? event.getStartDate().atStartOfDay(zone)
                : event.getStartTime().atZone(zone);
    }

    public String occurrenceKey(CalendarEvent event, Instant start) {
        if (start == null) return null;
        return event.isAllDay()
                ? "date:" + start.atZone(ZoneId.of(event.getTimeZone())).toLocalDate()
                : "instant:" + start;
    }

    /** Where the date starting at `start` takes place, which differs when it was moved. */
    public Instant effectiveStart(CalendarEvent event, Instant start) {
        return cancellations.findByEventIdAndOccurrenceKey(event.getId(), occurrenceKey(event, start))
                .map(change -> movedStart(event, change, start))
                .orElse(start);
    }

    public boolean isCancelled(CalendarEvent event, Instant start) {
        if (start == null || event.getRecurrenceFrequency() == null
                || event.getRecurrenceFrequency() == RecurrenceFrequency.NONE) {
            return false;
        }
        return cancellations.findByEventIdAndOccurrenceKey(event.getId(), occurrenceKey(event, start))
                .map(this::cancels)
                .orElse(false);
    }

    private Instant movedStart(CalendarEvent event, CalendarEventCancellation change, Instant start) {
        if (event.isAllDay() && change.getOverrideStartDate() != null) {
            return change.getOverrideStartDate().atStartOfDay(ZoneId.of(event.getTimeZone())).toInstant();
        }
        if (!event.isAllDay() && change.getOverrideStartTime() != null) return change.getOverrideStartTime();
        return start;
    }

    private boolean cancels(CalendarEventCancellation change) {
        return change.isDeleted() || change.getOccurrenceStatus() == CalendarEventStatus.CANCELLED;
    }

    private ZonedDateTime nextOccurrence(CalendarEvent event, ZonedDateTime current, ZoneId zone) {
        return switch (event.getRecurrenceFrequency()) {
            case DAILY -> current.plusDays(1);
            case WEEKLY -> current.plusWeeks(1);
            case MONTHLY -> nextMonthly(event, current, zone, 1);
            case CUSTOM -> switch (event.getRecurrenceUnit()) {
                case DAYS -> current.plusDays(event.getRecurrenceInterval());
                case WEEKS -> nextWeeklyOccurrence(event, current, zone);
                case MONTHS -> nextMonthly(event, current, zone, event.getRecurrenceInterval());
            };
            case NONE -> throw new IllegalStateException("A non-recurring event has no next occurrence.");
        };
    }

    private ZonedDateTime nextMonthly(CalendarEvent event, ZonedDateTime current, ZoneId zone, int months) {
        int anchorDay = firstStart(event).getDayOfMonth();
        YearMonth nextMonth = YearMonth.from(current).plusMonths(months);
        LocalDate nextDate = nextMonth.atDay(Math.min(anchorDay, nextMonth.lengthOfMonth()));
        return ZonedDateTime.of(nextDate, current.toLocalTime(), zone);
    }

    private ZonedDateTime nextWeeklyOccurrence(CalendarEvent event, ZonedDateTime current, ZoneId zone) {
        List<java.time.DayOfWeek> days = RecurrenceDays.decode(event.getRecurrenceDaysOfWeek());
        if (days.isEmpty()) return current.plusWeeks(event.getRecurrenceInterval());
        LocalDate nextDate = WeekdayRecurrence.next(firstStart(event).toLocalDate(), current.toLocalDate(), days,
                event.getRecurrenceInterval());
        return ZonedDateTime.of(nextDate, current.toLocalTime(), zone);
    }
}
