package org.osama.event;

import org.osama.user.CurrentUserService;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

import java.net.URI;
import java.util.List;

@RestController
@RequestMapping("/api/v1/events")
public class CalendarEventController {
    private final CalendarEventService eventService;
    private final CurrentUserService currentUserService;

    public CalendarEventController(CalendarEventService eventService, CurrentUserService currentUserService) {
        this.eventService = eventService;
        this.currentUserService = currentUserService;
    }

    @GetMapping
    public List<CalendarEventResponse> getEvents() {
        return eventService.getEvents(currentUserService.getCurrentUserId());
    }

    @GetMapping(value = "/export", produces = "text/calendar")
    public ResponseEntity<String> exportEvents() {
        String calendar = eventService.exportEventsIcs(currentUserService.getCurrentUserId());
        return ResponseEntity.ok()
                .contentType(new MediaType("text", "calendar", java.nio.charset.StandardCharsets.UTF_8))
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"claritard-calendar.ics\"")
                .body(calendar);
    }

    @PostMapping
    public ResponseEntity<CalendarEventResponse> createEvent(@RequestBody CalendarEventRequest request) {
        CalendarEventResponse event = eventService.createEvent(request, currentUserService.getCurrentUserId());
        URI location = ServletUriComponentsBuilder.fromCurrentRequest().path("/{id}")
                .buildAndExpand(event.id()).toUri();
        return ResponseEntity.created(location).body(event);
    }

    @PutMapping("/{eventId}")
    public CalendarEventResponse updateEvent(@PathVariable String eventId,
                                             @RequestBody CalendarEventRequest request) {
        return eventService.updateEvent(eventId, request, currentUserService.getCurrentUserId());
    }

    @PutMapping("/{eventId}/reminder")
    public List<CalendarEventResponse> updateEventReminder(
            @PathVariable String eventId,
            @RequestBody CalendarEventReminderRequest request
    ) {
        return eventService.updateEventReminder(
                eventId, request.minutesBefore(), request.scope(), request.occurrenceKey(),
                currentUserService.getCurrentUserId());
    }

    @DeleteMapping("/{eventId}")
    public ResponseEntity<Void> deleteEvent(@PathVariable String eventId) {
        eventService.deleteEvent(eventId, currentUserService.getCurrentUserId());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{eventId}/occurrences/cancel")
    public CalendarEventResponse cancelEventOccurrence(@PathVariable String eventId,
                                                        @RequestBody CalendarEventOccurrenceRequest request) {
        return eventService.cancelEventOccurrence(eventId, request, currentUserService.getCurrentUserId());
    }

    @PostMapping("/{eventId}/occurrences/status")
    public CalendarEventResponse updateEventOccurrenceStatus(@PathVariable String eventId,
                                                               @RequestBody CalendarEventOccurrenceRequest request) {
        return eventService.updateEventOccurrenceStatus(
                eventId, request, currentUserService.getCurrentUserId());
    }

    @PostMapping("/{eventId}/occurrences/move")
    public CalendarEventResponse moveEventOccurrence(@PathVariable String eventId,
                                                     @RequestBody CalendarEventOccurrenceRequest request) {
        return eventService.moveEventOccurrence(eventId, request, currentUserService.getCurrentUserId());
    }

    @DeleteMapping("/{eventId}/occurrences")
    public CalendarEventResponse deleteEventOccurrence(@PathVariable String eventId,
                                                        @RequestBody CalendarEventOccurrenceRequest request) {
        return eventService.deleteEventOccurrence(
                eventId, request, currentUserService.getCurrentUserId());
    }

    @DeleteMapping("/{eventId}/occurrences/future")
    public CalendarEventFutureDeletionResponse deleteFutureEventOccurrences(
            @PathVariable String eventId,
            @RequestBody CalendarEventOccurrenceRequest request
    ) {
        return eventService.deleteFutureOccurrences(eventId, request, currentUserService.getCurrentUserId());
    }

    @DeleteMapping("/{eventId}/occurrences/cancel")
    public CalendarEventResponse restoreEventOccurrence(@PathVariable String eventId,
                                                        @RequestParam String occurrenceKey) {
        return eventService.restoreEventOccurrence(
                eventId, occurrenceKey, currentUserService.getCurrentUserId());
    }
}
