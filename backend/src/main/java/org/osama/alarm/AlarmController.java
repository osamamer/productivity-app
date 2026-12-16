package org.osama.alarm;

import org.osama.user.CurrentUserService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;

@RestController
@RequestMapping("/api/v1/alarms")
public class AlarmController {
    private final UpcomingAlarmPlanner planner;
    private final AlarmSettingService settings;
    private final AlarmPreferenceService preferences;
    private final AlarmHandledService handled;
    private final CurrentUserService currentUserService;

    public AlarmController(UpcomingAlarmPlanner planner, AlarmSettingService settings,
                           AlarmPreferenceService preferences, AlarmHandledService handled,
                           CurrentUserService currentUserService) {
        this.planner = planner;
        this.settings = settings;
        this.preferences = preferences;
        this.handled = handled;
        this.currentUserService = currentUserService;
    }

    /** What devices schedule locally: every alarm of the next `days` days (1 to 7). */
    @GetMapping("/upcoming")
    public UpcomingAlarmsResponse upcoming(@RequestParam(defaultValue = "3") int days) {
        return planner.upcoming(currentUserService.getCurrentUserId(), Instant.now(), days);
    }

    @GetMapping("/preferences")
    public AlarmPreferenceDto preferences() {
        return preferences.get(currentUserService.getCurrentUserId());
    }

    @PutMapping("/preferences")
    public AlarmPreferenceDto savePreferences(@RequestBody AlarmPreferenceDto request) {
        return preferences.save(request, currentUserService.getCurrentUserId());
    }

    @GetMapping("/tasks/{taskId}")
    public AlarmSettingDto taskSetting(@PathVariable String taskId) {
        return settings.forTask(taskId, currentUserService.getCurrentUserId());
    }

    @PutMapping("/tasks/{taskId}")
    public AlarmSettingDto setTaskSetting(@PathVariable String taskId, @RequestBody AlarmSettingRequest request) {
        return settings.setForTask(taskId, request, currentUserService.getCurrentUserId());
    }

    @GetMapping("/events/{eventId}")
    public AlarmSettingDto eventSetting(@PathVariable String eventId,
                                        @RequestParam(required = false) String occurrenceKey) {
        return settings.forEvent(eventId, occurrenceKey, currentUserService.getCurrentUserId());
    }

    @PutMapping("/events/{eventId}")
    public AlarmSettingDto setEventSetting(@PathVariable String eventId, @RequestBody AlarmSettingRequest request) {
        return settings.setForEvent(eventId, request, currentUserService.getCurrentUserId());
    }

    /** A device dismissed an alarm, or the person skipped one ahead of time. */
    @PostMapping("/handled")
    public ResponseEntity<Void> handled(@RequestBody AlarmHandledRequest request) {
        handled.record(request == null ? null : request.key(), request == null ? null : request.action(),
                currentUserService.getCurrentUserId());
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/skipped")
    public ResponseEntity<Void> unskip(@RequestParam String key) {
        handled.unskip(key, currentUserService.getCurrentUserId());
        return ResponseEntity.noContent().build();
    }

    /** The notification was opened, so its reminder does not escalate to an alarm. */
    @PostMapping("/opened/{notificationId}")
    public ResponseEntity<Void> opened(@PathVariable String notificationId) {
        handled.reminderOpened(notificationId, currentUserService.getCurrentUserId());
        return ResponseEntity.noContent().build();
    }
}
