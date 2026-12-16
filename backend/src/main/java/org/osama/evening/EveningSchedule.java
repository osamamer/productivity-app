package org.osama.evening;

import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;

/**
 * Clock rules for an evening. An evening runs past midnight and ends at 05:00, so times before
 * 05:00 belong to the evening of the day before. Must stay in step with the web app's
 * {@code components/evening/eveningClock.ts}.
 */
public final class EveningSchedule {
    static final int NIGHT_ENDS_HOUR = 5;
    static final int CHECK_MINUTES_BEFORE_START = 30;
    static final int LANDING_MINUTES_BEFORE_BEDTIME = 45;
    private static final int MINUTES_PER_DAY = 24 * 60;

    private EveningSchedule() {
    }

    public static LocalDate eveningDate(ZonedDateTime now) {
        LocalDate date = now.toLocalDate();
        return now.getHour() < NIGHT_ENDS_HOUR ? date.minusDays(1) : date;
    }

    /** Minutes since 05:00, which orders 23:30 before 00:30. */
    static int eveningMinute(LocalTime time) {
        return Math.floorMod(time.getHour() * 60 + time.getMinute() - NIGHT_ENDS_HOUR * 60, MINUTES_PER_DAY);
    }

    static ZonedDateTime checkAt(EveningPreference preference, LocalDate date, ZoneId zone) {
        return at(date, preference.getStartsAt(), zone).minusMinutes(CHECK_MINUTES_BEFORE_START);
    }

    /** Never before the evening itself starts, however short the evening is. */
    static ZonedDateTime landingAt(EveningPreference preference, LocalDate date, ZoneId zone) {
        ZonedDateTime landing = at(date, preference.getBedtime(), zone).minusMinutes(LANDING_MINUTES_BEFORE_BEDTIME);
        ZonedDateTime start = at(date, preference.getStartsAt(), zone);
        return landing.isBefore(start) ? start : landing;
    }

    /** When the bedtime of the evening of `date` comes; after midnight it is on the next calendar day. */
    public static ZonedDateTime bedtimeAt(LocalTime bedtime, LocalDate date, ZoneId zone) {
        return at(date, bedtime, zone);
    }

    static boolean isProtected(EveningPreference preference, ZonedDateTime now) {
        return preference.isEnabled()
                && eveningMinute(now.toLocalTime()) >= eveningMinute(preference.getStartsAt());
    }

    private static ZonedDateTime at(LocalDate eveningDate, LocalTime time, ZoneId zone) {
        LocalDate date = time.getHour() < NIGHT_ENDS_HOUR ? eveningDate.plusDays(1) : eveningDate;
        return ZonedDateTime.of(date, time, zone);
    }
}
