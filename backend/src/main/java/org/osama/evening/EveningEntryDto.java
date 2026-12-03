package org.osama.evening;

/** One evening's answers. Saving replaces all of them. */
public record EveningEntryDto(
        EveningAnswer answer,
        String parkedNote,
        String unwind,
        String oneThing,
        OneThingPlan oneThingPlan,
        EveningLanding landing,
        boolean followedUp
) {
    static EveningEntryDto from(Evening evening) {
        return new EveningEntryDto(evening.getAnswer(), evening.getParkedNote(), evening.getUnwind(),
                evening.getOneThing(), evening.getOneThingPlan(), evening.getLanding(), evening.isFollowedUp());
    }
}
