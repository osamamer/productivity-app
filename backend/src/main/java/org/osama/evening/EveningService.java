package org.osama.evening;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.osama.reminder.NotificationService;
import org.osama.reminder.NotificationType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.UUID;

@Service
@Slf4j
@RequiredArgsConstructor
public class EveningService {
    private static final int MAX_NOTE = 1000;
    private static final int MAX_THING = 200;
    private static final int MAX_UNWIND = 40;

    private final EveningRepository eveningRepository;
    private final EveningPreferenceRepository preferenceRepository;
    private final NotificationService notificationService;

    @Transactional(readOnly = true)
    public EveningResponse get(LocalDate date, String userId) {
        return new EveningResponse(date, EveningPreferenceDto.from(preferenceOf(userId)),
                entry(userId, date), entry(userId, date.minusDays(1)));
    }

    @Transactional
    public EveningResponse save(LocalDate date, EveningEntryDto entry, String userId) {
        String oneThing = trimmed(entry.oneThing(), MAX_THING, "The one thing");
        if (entry.oneThingPlan() != null && oneThing == null) {
            throw new IllegalArgumentException("The one thing is required.");
        }
        Evening evening = eveningRepository.findByUserIdAndDate(userId, date).orElseGet(() -> newEvening(userId, date));
        evening.setAnswer(entry.answer());
        evening.setParkedNote(trimmed(entry.parkedNote(), MAX_NOTE, "The note"));
        evening.setUnwind(trimmed(entry.unwind(), MAX_UNWIND, "The way to unwind"));
        evening.setOneThing(oneThing);
        evening.setOneThingPlan(entry.oneThingPlan());
        evening.setLanding(entry.landing());
        evening.setFollowedUp(entry.followedUp());
        eveningRepository.save(evening);
        clearAnsweredNotifications(evening);
        log.info("Evening saved: userId={} date={} answer={} landing={}",
                userId, date, evening.getAnswer(), evening.getLanding());
        return get(date, userId);
    }

    @Transactional
    public EveningPreferenceDto savePreference(EveningPreferenceDto request, String userId) {
        if (request.startsAt() == null || request.bedtime() == null) {
            throw new IllegalArgumentException("An evening start and a bedtime are required.");
        }
        if (EveningSchedule.eveningMinute(request.bedtime()) <= EveningSchedule.eveningMinute(request.startsAt())) {
            throw new IllegalArgumentException("Bedtime must be after the evening starts.");
        }
        EveningPreference preference = preferenceOf(userId);
        preference.setEnabled(request.enabled());
        preference.setStartsAt(request.startsAt());
        preference.setBedtime(request.bedtime());
        preference.setTimeZone(validZone(request.timeZone()));
        preferenceRepository.save(preference);
        if (!preference.isEnabled()) {
            notificationService.clearPending(userId, NotificationType.EVENING_CHECK);
            notificationService.clearPending(userId, NotificationType.EVENING_LANDING);
        }
        return EveningPreferenceDto.from(preference);
    }

    /** Whether the user's evening has started, when the app holds back its own check-ups. */
    @Transactional(readOnly = true)
    public boolean isProtected(String userId, Instant now) {
        return preferenceRepository.findById(userId)
                .map(preference -> EveningSchedule.isProtected(preference,
                        now.atZone(ZoneId.of(preference.getTimeZone()))))
                .orElse(false);
    }

    private void clearAnsweredNotifications(Evening evening) {
        if (evening.getAnswer() != null) {
            notificationService.clearPending(evening.getUserId(), NotificationType.EVENING_CHECK);
        }
        if (evening.getLanding() != null || evening.getAnswer() == EveningAnswer.OUT) {
            notificationService.clearPending(evening.getUserId(), NotificationType.EVENING_LANDING);
        }
    }

    private EveningPreference preferenceOf(String userId) {
        return preferenceRepository.findById(userId).orElseGet(() -> {
            EveningPreference preference = new EveningPreference();
            preference.setUserId(userId);
            return preference;
        });
    }

    private EveningEntryDto entry(String userId, LocalDate date) {
        return eveningRepository.findByUserIdAndDate(userId, date).map(EveningEntryDto::from).orElse(null);
    }

    private static Evening newEvening(String userId, LocalDate date) {
        Evening evening = new Evening();
        evening.setId(UUID.randomUUID().toString());
        evening.setUserId(userId);
        evening.setDate(date);
        return evening;
    }

    private static String trimmed(String value, int maxLength, String label) {
        if (value == null || value.isBlank()) return null;
        String text = value.strip();
        if (text.length() > maxLength) {
            throw new IllegalArgumentException(label + " can be at most " + maxLength + " characters.");
        }
        return text;
    }

    private static String validZone(String zone) {
        try {
            return ZoneId.of(zone == null || zone.isBlank() ? "UTC" : zone).getId();
        } catch (DateTimeException exception) {
            throw new IllegalArgumentException("Unknown time zone: " + zone, exception);
        }
    }
}
