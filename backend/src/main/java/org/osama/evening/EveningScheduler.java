package org.osama.evening;

import org.osama.reminder.NotificationService;
import org.osama.reminder.NotificationType;
import org.osama.user.User;
import org.osama.user.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZonedDateTime;

/** Sends the day-end question and the message before bedtime, each at most once an evening. */
@Service
public class EveningScheduler {
    // Covers a restart or a slow minute; an evening message later than this is not worth sending.
    private static final Duration RECOVERY_WINDOW = Duration.ofMinutes(5);

    private final EveningPreferenceRepository preferenceRepository;
    private final EveningRepository eveningRepository;
    private final UserRepository userRepository;
    private final NotificationService notificationService;
    private final Clock clock;

    @Autowired
    public EveningScheduler(EveningPreferenceRepository preferenceRepository, EveningRepository eveningRepository,
                            UserRepository userRepository, NotificationService notificationService) {
        this(preferenceRepository, eveningRepository, userRepository, notificationService, Clock.systemUTC());
    }

    EveningScheduler(EveningPreferenceRepository preferenceRepository, EveningRepository eveningRepository,
                     UserRepository userRepository, NotificationService notificationService, Clock clock) {
        this.preferenceRepository = preferenceRepository;
        this.eveningRepository = eveningRepository;
        this.userRepository = userRepository;
        this.notificationService = notificationService;
        this.clock = clock;
    }

    @Scheduled(cron = "0 * * * * *")
    @Transactional
    public void sendDueMessages() {
        preferenceRepository.findAllByEnabledTrue().forEach(preference ->
                userRepository.findUserById(preference.getUserId())
                        .filter(user -> Boolean.TRUE.equals(user.getActive()))
                        .ifPresent(user -> sendDue(user, preference)));
    }

    private void sendDue(User user, EveningPreference preference) {
        ZoneId zone = ZoneId.of(preference.getTimeZone());
        ZonedDateTime now = clock.instant().atZone(zone);
        LocalDate date = EveningSchedule.eveningDate(now);
        Evening evening = eveningRepository.findByUserIdAndDate(user.getId(), date).orElseGet(Evening::new);
        if (evening.getAnswer() == EveningAnswer.OUT) return;

        ZonedDateTime checkAt = EveningSchedule.checkAt(preference, date, zone);
        if (evening.getAnswer() == null && isDue(checkAt, now)) {
            notificationService.createEveningNotification(user, NotificationType.EVENING_CHECK, date,
                    checkAt.toInstant(), "How was today?", "Close the day before your evening starts.");
        }
        ZonedDateTime landingAt = EveningSchedule.landingAt(preference, date, zone);
        if (evening.getLanding() == null && isDue(landingAt, now)) {
            notificationService.createEveningNotification(user, NotificationType.EVENING_LANDING, date,
                    landingAt.toInstant(), "Soft landing", "Your bedtime is " + preference.getBedtime() + ".");
        }
    }

    private static boolean isDue(ZonedDateTime scheduledAt, ZonedDateTime now) {
        return !scheduledAt.isAfter(now) && scheduledAt.plus(RECOVERY_WINDOW).isAfter(now);
    }
}
