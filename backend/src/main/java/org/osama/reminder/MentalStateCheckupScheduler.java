package org.osama.reminder;

import lombok.extern.slf4j.Slf4j;
import org.osama.evening.EveningService;
import org.osama.user.User;
import org.osama.user.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;

@Service
@Slf4j
public class MentalStateCheckupScheduler {
    private static final int MINUTES_PER_DAY = 24 * 60;
    private static final int DEFAULT_INTERVAL_MINUTES = 180;
    private static final LocalTime DEFAULT_START_TIME = LocalTime.of(9, 0);
    private static final int DEFAULT_TIMES_PER_DAY = 5;
    private static final int RECOVERY_WINDOW_MINUTES = 5;
    private static final String SERVER_TIME_ZONE = "SERVER";

    private final UserRepository userRepository;
    private final NotificationService notificationService;
    private final EveningService eveningService;
    private final Clock clock;

    @Autowired
    public MentalStateCheckupScheduler(UserRepository userRepository,
                                       NotificationService notificationService,
                                       EveningService eveningService) {
        this(userRepository, notificationService, eveningService, Clock.systemDefaultZone());
    }

    MentalStateCheckupScheduler(UserRepository userRepository,
                                NotificationService notificationService,
                                EveningService eveningService,
                                Clock clock) {
        this.userRepository = userRepository;
        this.notificationService = notificationService;
        this.eveningService = eveningService;
        this.clock = clock;
    }

    @Scheduled(cron = "0 * * * * *")
    @Transactional
    public void createDueCheckups() {
        Instant now = clock.instant();

        userRepository.findAllByActiveTrue().forEach(user -> {
            // A started evening belongs to the person, so check-ups (repeats too) wait for the next day.
            if (Boolean.FALSE.equals(user.getCheckupNotificationsEnabled())
                    || eveningService.isProtected(user.getId(), now)) {
                notificationService.clearPendingCheckupNotifications(user.getId());
                return;
            }

            ZoneId zone = zoneFor(user);
            ZonedDateTime currentMinute = now.atZone(zone).withSecond(0).withNano(0);
            for (int minutesLate = 0; minutesLate <= RECOVERY_WINDOW_MINUTES; minutesLate++) {
                ZonedDateTime scheduledAt = currentMinute.minusMinutes(minutesLate);
                if (isScheduledFor(user, scheduledAt)) {
                    notificationService.createCheckupNotification(user, scheduledAt);
                }
            }
        });
        log.debug("Mental state check-up notifications evaluated: now={}", now);
    }

    private ZoneId zoneFor(User user) {
        return user.getCheckupTimeZone() == null || user.getCheckupTimeZone().isBlank()
                || SERVER_TIME_ZONE.equals(user.getCheckupTimeZone())
                ? clock.getZone()
                : ZoneId.of(user.getCheckupTimeZone());
    }

    boolean isScheduledFor(User user, ZonedDateTime scheduledAt) {
        if (Boolean.FALSE.equals(user.getCheckupNotificationsEnabled())) {
            return false;
        }

        int intervalMinutes = user.getCheckupIntervalMinutes() == null
                ? DEFAULT_INTERVAL_MINUTES : user.getCheckupIntervalMinutes();
        LocalTime startTime = user.getCheckupStartTime() == null
                ? DEFAULT_START_TIME : user.getCheckupStartTime();
        int timesPerDay = user.getCheckupTimesPerDay() == null
                ? DEFAULT_TIMES_PER_DAY : user.getCheckupTimesPerDay();
        int currentMinute = scheduledAt.getHour() * 60 + scheduledAt.getMinute();
        int startMinute = startTime.getHour() * 60 + startTime.getMinute();
        long finalCheckupMinute = startMinute + (long) (timesPerDay - 1) * intervalMinutes;

        // Midnight belongs to the previous schedule when it is that schedule's final reminder.
        // The scheduler runs on the next calendar date, so it needs this explicit boundary case.
        if (currentMinute == 0 && finalCheckupMinute == MINUTES_PER_DAY) {
            return true;
        }

        int elapsedMinutes = currentMinute - startMinute;

        return elapsedMinutes >= 0
                && elapsedMinutes % intervalMinutes == 0
                && elapsedMinutes / intervalMinutes < timesPerDay;
    }
}
