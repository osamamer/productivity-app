package org.osama.nudge;

import lombok.RequiredArgsConstructor;
import org.osama.user.CurrentUserService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;

@RestController
@RequestMapping("/api/v1/nudges")
@RequiredArgsConstructor
public class NudgeController {
    private final NudgeService nudgeService;
    private final CurrentUserService currentUserService;

    public record ShownRequest(NudgeKind kind, String subject) {
    }

    public record AnswerRequest(String response) {
    }

    @GetMapping("/{date}")
    public NudgeResponse get(@PathVariable LocalDate date) {
        return nudgeService.get(date, currentUserService.getCurrentUserId());
    }

    @PutMapping("/preference")
    public NudgePreferenceDto savePreference(@RequestBody NudgePreferenceDto preference) {
        return nudgeService.savePreference(preference, currentUserService.getCurrentUserId());
    }

    @PutMapping("/{date}/morning")
    public NudgeResponse saveMorning(@PathVariable LocalDate date, @RequestBody NudgeResponse.MorningDto morning) {
        return nudgeService.saveMorning(date, morning.taskId(), currentUserService.getCurrentUserId());
    }

    @PostMapping("/{date}")
    public NudgeResponse show(@PathVariable LocalDate date, @RequestBody ShownRequest request) {
        return nudgeService.show(date, request.kind(), request.subject(), currentUserService.getCurrentUserId());
    }

    @PutMapping("/{date}/{kind}/response")
    public NudgeResponse answer(@PathVariable LocalDate date, @PathVariable NudgeKind kind,
                                @RequestBody AnswerRequest request) {
        return nudgeService.answer(date, kind, request.response(), currentUserService.getCurrentUserId());
    }
}
