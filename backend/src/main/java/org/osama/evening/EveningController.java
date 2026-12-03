package org.osama.evening;

import lombok.RequiredArgsConstructor;
import org.osama.user.CurrentUserService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;

@RestController
@RequestMapping("/api/v1/evenings")
@RequiredArgsConstructor
public class EveningController {
    private final EveningService eveningService;
    private final CurrentUserService currentUserService;

    @GetMapping("/{date}")
    public EveningResponse get(@PathVariable LocalDate date) {
        return eveningService.get(date, currentUserService.getCurrentUserId());
    }

    @PutMapping("/{date}")
    public EveningResponse save(@PathVariable LocalDate date, @RequestBody EveningEntryDto entry) {
        return eveningService.save(date, entry, currentUserService.getCurrentUserId());
    }

    @PutMapping("/preference")
    public EveningPreferenceDto savePreference(@RequestBody EveningPreferenceDto preference) {
        return eveningService.savePreference(preference, currentUserService.getCurrentUserId());
    }
}
