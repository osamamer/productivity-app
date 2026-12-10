package org.osama.stat;

import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.osama.user.CurrentUserService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/stats/week-plan")
@RequiredArgsConstructor
public class StatWeekPlanController {
    private final StatWeekPlanService statWeekPlanService;
    private final CurrentUserService currentUserService;
    private final SecretStatsAccessService secretStatsAccessService;

    @PutMapping
    public ResponseEntity<Void> replaceWeekPlan(
            @RequestBody WeekPlanRequest request,
            @RequestHeader(value = "X-Secret-Stats-Access", required = false) String accessToken) {
        String userId = currentUserService.getCurrentUserId();
        if (request.getItemsByStat() != null) {
            request.getItemsByStat().keySet().forEach(id -> secretStatsAccessService.requireDefinitionAccess(id, userId, accessToken));
            statWeekPlanService.replaceWeekPlanItems(request.getWeekStartDate(), request.getTimeZone(), request.getItemsByStat(), userId);
            return ResponseEntity.noContent().build();
        }
        Map<String, List<String>> timesByStat = request.getTimesByStat() == null ? Map.of() : request.getTimesByStat();
        timesByStat.keySet().forEach(id -> secretStatsAccessService.requireDefinitionAccess(id, userId, accessToken));
        statWeekPlanService.replaceWeekPlan(request.getWeekStartDate(), request.getTimeZone(), timesByStat, userId);
        return ResponseEntity.noContent().build();
    }

    @Data
    public static class WeekPlanRequest {
        LocalDate weekStartDate;
        String timeZone;
        // Local date-times (yyyy-MM-ddTHH:mm) per stat; a stat listed with no times has its week cleared.
        Map<String, List<String>> timesByStat;
        // Preferred over timesByStat: each stat's planned times with how long each one takes.
        Map<String, List<StatWeekPlanService.PlannedTime>> itemsByStat;
    }
}
