package org.osama.alarm;

import org.osama.evening.EveningSchedule;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;

/**
 * When the evening's alarms ring between two instants. Pure, so the clock rules can be read in tests.
 * The bedtime follows {@link EveningSchedule}: a bedtime before 05:00 belongs to the evening of the day before,
 * and the evening's weekday is what the chosen days name.
 */
final class EveningAlarmTimes {
    record Ring(LocalDate date, Instant at) {
    }

    private EveningAlarmTimes() {
    }

    /** Wake-up rings in (from, until]; `days` empty means every day. `date` is the morning's date. */
    static List<Ring> wakeUps(LocalTime time, Collection<DayOfWeek> days, ZoneId zone, Instant from, Instant until) {
        List<Ring> rings = new ArrayList<>();
        for (LocalDate date = from.atZone(zone).toLocalDate(); !date.isAfter(until.atZone(zone).toLocalDate());
             date = date.plusDays(1)) {
            if (!days.isEmpty() && !days.contains(date.getDayOfWeek())) continue;
            add(rings, date, ZonedDateTime.of(date, time, zone).toInstant(), from, until);
        }
        return rings;
    }

    /** Bedtime rings in (from, until]; `date` is the evening's date, which `days` are matched against. */
    static List<Ring> bedtimes(LocalTime bedtime, Collection<DayOfWeek> days, ZoneId zone, Instant from, Instant until) {
        List<Ring> rings = new ArrayList<>();
        LocalDate first = EveningSchedule.eveningDate(from.atZone(zone));
        for (LocalDate date = first; !date.isAfter(until.atZone(zone).toLocalDate()); date = date.plusDays(1)) {
            if (!days.isEmpty() && !days.contains(date.getDayOfWeek())) continue;
            add(rings, date, EveningSchedule.bedtimeAt(bedtime, date, zone).toInstant(), from, until);
        }
        return rings;
    }

    private static void add(List<Ring> rings, LocalDate date, Instant at, Instant from, Instant until) {
        if (at.isAfter(from) && !at.isAfter(until)) rings.add(new Ring(date, at));
    }
}
