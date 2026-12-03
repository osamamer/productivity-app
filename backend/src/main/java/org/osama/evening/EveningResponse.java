package org.osama.evening;

import java.time.LocalDate;

/** {@code evening} and {@code previous} are null when nothing was answered on that date. */
public record EveningResponse(
        LocalDate date,
        EveningPreferenceDto preference,
        EveningEntryDto evening,
        EveningEntryDto previous
) {
}
