package org.osama.user;

import com.fasterxml.jackson.annotation.JsonFormat;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.osama.task.recurrence.LeftoverDailyTaskCleanup;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

import java.net.URI;
import java.time.LocalTime;
import java.util.List;

@RestController
@RequestMapping("/api/v1/users")
@RequiredArgsConstructor
@Slf4j
public class UserController {

    private final CurrentUserService currentUserService;
    private final UserService userService;
    private final LeftoverDailyTaskCleanup leftoverDailyTaskCleanup;

    @PostMapping
    public ResponseEntity<UserResponse> createUser(@RequestBody CreateUserRequest request) {
        User user = userService.createUser(
                request.email(),
                request.firstName(),
                request.lastName(),
                request.username(),
                request.keycloakId()
        );

        // Build Location header with URI of created resource
        URI location = ServletUriComponentsBuilder
                .fromCurrentRequest()
                .path("/{id}")
                .buildAndExpand(user.getId())
                .toUri();

        // Return 201 Created with Location header and body
        return ResponseEntity.created(location).body(UserResponse.from(user));
    }

    @GetMapping("/{userId}")
    public ResponseEntity<UserResponse> getUserById(@PathVariable String userId) {
        return userService.getUserById(userId)
                .map(UserResponse::from)
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    @GetMapping("/email/{email}")
    public ResponseEntity<UserResponse> getUserByEmail(@PathVariable String email) {
        return userService.getUserByEmail(email)
                .map(UserResponse::from)
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    @GetMapping("/username/{username}")
    public ResponseEntity<UserResponse> getUserByUsername(@PathVariable String username) {
        return userService.getUserByUsername(username)
                .map(UserResponse::from)
                .map(ResponseEntity::ok)
                .orElse(ResponseEntity.notFound().build());
    }

    @GetMapping
    public ResponseEntity<List<UserResponse>> getAllUsers() {
        List<UserResponse> users = userService.getAllUsers()
                .stream()
                .map(UserResponse::from)
                .toList();
        return ResponseEntity.ok(users);
    }

    @PutMapping("/{userId}")
    public ResponseEntity<UserResponse> updateUser(
            @PathVariable String userId,
            @RequestBody UpdateUserRequest request
    ) {
        User updatedUser = userService.updateUser(
                userId,
                request.email(),
                request.firstName(),
                request.lastName(),
                request.username()
        );
        // Return 200 OK with updated user
        return ResponseEntity.ok(UserResponse.from(updatedUser));
    }

    @GetMapping("/me/preferences")
    public UserPreferencesResponse getMyPreferences() {
        return UserPreferencesResponse.from(currentUserService.getCurrentUser());
    }

    @PatchMapping("/me/preferences")
    public UserPreferencesResponse updateMyPreferences(@RequestBody UpdatePreferencesRequest request) {
        User updatedUser = userService.updatePreferences(
                currentUserService.getCurrentUserId(),
                request.toUpdates()
        );
        if (Boolean.TRUE.equals(request.autoDeleteLeftoverDailyTasks())) {
            leftoverDailyTaskCleanup.clean(updatedUser.getId());
        }
        return UserPreferencesResponse.from(updatedUser);
    }

    @PatchMapping("/{userId}/deactivate")
    public ResponseEntity<UserResponse> deactivateUser(@PathVariable String userId) {
        userService.deactivateUser(userId);
        // Return the updated user
        User user = userService.getUserById(userId)
                .orElseThrow(() -> new IllegalStateException("User should exist after deactivation"));
        return ResponseEntity.ok(UserResponse.from(user));
    }

    @PatchMapping("/{userId}/activate")
    public ResponseEntity<UserResponse> activateUser(@PathVariable String userId) {
        userService.activateUser(userId);
        // Return the updated user
        User user = userService.getUserById(userId)
                .orElseThrow(() -> new IllegalStateException("User should exist after activation"));
        return ResponseEntity.ok(UserResponse.from(user));
    }

    @DeleteMapping("/{userId}")
    public ResponseEntity<Void> deleteUser(@PathVariable String userId) {
        userService.deleteUser(userId);
        // Return 204 No Content (standard for successful DELETE)
        return ResponseEntity.noContent().build();
    }

    @PutMapping("/me/password")
    public ResponseEntity<Void> changePassword(@RequestBody ChangePasswordRequest request) {
        User user = currentUserService.getCurrentUser();
        String username = currentUserService.getCurrentJwt().getClaimAsString("preferred_username");

        userService.changePassword(
                username != null && !username.isBlank() ? username : user.getUsername(),
                user.getKeycloakId(),
                request.currentPassword(),
                request.newPassword()
        );

        return ResponseEntity.status(HttpStatus.NO_CONTENT).build();
    }

    // DTOs
    public record CreateUserRequest(
            String email,
            String firstName,
            String lastName,
            String username,
            String keycloakId
    ) {}

    public record UpdateUserRequest(
            String email,
            String firstName,
            String lastName,
            String username
    ) {}

    public record ChangePasswordRequest(
            String currentPassword,
            String newPassword
    ) {}

    public record UpdatePreferencesRequest(
            Boolean autoStartPomodoroSessions,
            Boolean checkupNotificationsEnabled,
            Boolean repeatCheckupNotificationsEnabled,
            Integer checkupIntervalMinutes,
            @JsonFormat(pattern = "HH:mm")
            LocalTime checkupStartTime,
            Integer checkupTimesPerDay,
            String checkupTimeZone,
            String pomodoroSoundId,
            Boolean showCompletedHomeTasks,
            Boolean excludeTodayCompletedTasks,
            Boolean showClosedMentalThreads,
            Boolean soundEffectsEnabled,
            Boolean whiteNoiseEnabled,
            Boolean muteFocusNoiseDuringBreaks,
            Boolean pomodoroSecondsMode,
            Integer pomodoroLongBreakCooldown,
            Integer pomodoroFocusDuration,
            Integer pomodoroShortBreakDuration,
            Integer pomodoroLongBreakDuration,
            Integer pomodoroNumFocuses,
            Integer pomodoroTimeAdjustmentMinutes,
            String themeMode,
            String accentColor,
            Integer meditationDurationMinutes,
            Integer meditationIntervalBells,
            String meditationSound,
            Integer homeDayEndHour,
            @JsonFormat(pattern = "HH:mm")
            LocalTime defaultTaskTime,
            Boolean autoDeleteLeftoverDailyTasks,
            Boolean recordNoForMissedTasks
    ) {
        UserPreferenceUpdates toUpdates() {
            return new UserPreferenceUpdates(autoStartPomodoroSessions,
                    checkupNotificationsEnabled, repeatCheckupNotificationsEnabled, checkupIntervalMinutes,
                    checkupStartTime, checkupTimesPerDay, checkupTimeZone, pomodoroSoundId, showCompletedHomeTasks,
                    excludeTodayCompletedTasks, showClosedMentalThreads, soundEffectsEnabled, whiteNoiseEnabled,
                    muteFocusNoiseDuringBreaks, pomodoroSecondsMode, pomodoroLongBreakCooldown, pomodoroFocusDuration,
                    pomodoroShortBreakDuration, pomodoroLongBreakDuration, pomodoroNumFocuses,
                    pomodoroTimeAdjustmentMinutes,
                    themeMode, accentColor,
                    meditationDurationMinutes, meditationIntervalBells, meditationSound, homeDayEndHour,
                    defaultTaskTime, autoDeleteLeftoverDailyTasks, recordNoForMissedTasks);
        }
    }

    public record UserPreferencesResponse(
            boolean autoStartPomodoroSessions,
            String pomodoroSoundId,
            boolean checkupNotificationsEnabled,
            boolean repeatCheckupNotificationsEnabled,
            int checkupIntervalMinutes,
            @JsonFormat(pattern = "HH:mm")
            LocalTime checkupStartTime,
            int checkupTimesPerDay,
            String checkupTimeZone,
            Boolean showCompletedHomeTasks,
            Boolean excludeTodayCompletedTasks,
            Boolean showClosedMentalThreads,
            Boolean soundEffectsEnabled,
            Boolean whiteNoiseEnabled,
            Boolean muteFocusNoiseDuringBreaks,
            Boolean pomodoroSecondsMode,
            Integer pomodoroLongBreakCooldown,
            Integer pomodoroFocusDuration,
            Integer pomodoroShortBreakDuration,
            Integer pomodoroLongBreakDuration,
            Integer pomodoroNumFocuses,
            Integer pomodoroTimeAdjustmentMinutes,
            String themeMode,
            String accentColor,
            Integer meditationDurationMinutes,
            Integer meditationIntervalBells,
            String meditationSound,
            int homeDayEndHour,
            @JsonFormat(pattern = "HH:mm")
            LocalTime defaultTaskTime,
            boolean autoDeleteLeftoverDailyTasks,
            boolean recordNoForMissedTasks
    ) {
        static UserPreferencesResponse from(User user) {
            return new UserPreferencesResponse(
                    !Boolean.FALSE.equals(user.getAutoStartPomodoroSessions()),
                    user.getPomodoroSoundId(),
                    !Boolean.FALSE.equals(user.getCheckupNotificationsEnabled()),
                    !Boolean.FALSE.equals(user.getRepeatCheckupNotificationsEnabled()),
                    user.getCheckupIntervalMinutes(),
                    user.getCheckupStartTime(),
                    user.getCheckupTimesPerDay(),
                    user.getCheckupTimeZone(),
                    user.getShowCompletedHomeTasks(),
                    user.getExcludeTodayCompletedTasks(),
                    user.getShowClosedMentalThreads(),
                    user.getSoundEffectsEnabled(),
                    user.getWhiteNoiseEnabled(),
                    !Boolean.FALSE.equals(user.getMuteFocusNoiseDuringBreaks()),
                    user.getPomodoroSecondsMode(),
                    user.getPomodoroLongBreakCooldown(),
                    user.getPomodoroFocusDuration(),
                    user.getPomodoroShortBreakDuration(),
                    user.getPomodoroLongBreakDuration(),
                    user.getPomodoroNumFocuses(),
                    user.getPomodoroTimeAdjustmentMinutes(),
                    user.getThemeMode(),
                    user.getAccentColor(),
                    user.getMeditationDurationMinutes(),
                    user.getMeditationIntervalBells(),
                    user.getMeditationSound(),
                    user.getHomeDayEndHour() == null ? 0 : user.getHomeDayEndHour(),
                    user.getDefaultTaskTime() == null ? User.DEFAULT_TASK_TIME : user.getDefaultTaskTime()
            ,
                    Boolean.TRUE.equals(user.getAutoDeleteLeftoverDailyTasks()),
                    Boolean.TRUE.equals(user.getRecordNoForMissedTasks()));
        }
    }
}
