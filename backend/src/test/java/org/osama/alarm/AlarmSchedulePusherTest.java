package org.osama.alarm;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.osama.reminder.ExpoPushNotificationService;
import org.osama.reminder.MobilePushTokenRepository;
import org.osama.reminder.MobilePushTokenService;
import org.osama.user.User;
import org.osama.user.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Phones ring from a schedule the server pushes; here Expo's push service is a local HTTP server. */
@SpringBootTest
@ActiveProfiles("test")
@Transactional
class AlarmSchedulePusherTest {
    private static final LocalDate DAY = LocalDate.now(ZoneOffset.UTC).plusDays(1);
    private static final Instant NIGHT = DAY.atTime(3, 0).toInstant(ZoneOffset.UTC);

    @Autowired AlarmPreferenceService preferences;
    @Autowired AlarmHandledService handled;
    @Autowired UpcomingAlarmPlanner planner;
    @Autowired MobilePushTokenRepository tokens;
    @Autowired MobilePushTokenService tokenService;
    @Autowired UserRepository users;
    @Autowired ObjectMapper json;

    private final List<JsonNode> requests = Collections.synchronizedList(new ArrayList<>());
    private HttpServer expo;
    private int status = 200;
    private AlarmSchedulePusher pusher;
    private User user;

    @BeforeEach
    void setUp() throws IOException {
        expo = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        expo.createContext("/", exchange -> {
            JsonNode messages = json.readTree(exchange.getRequestBody());
            requests.add(messages);
            String tickets = String.join(",", Collections.nCopies(messages.size(), "{\"status\":\"ok\"}"));
            byte[] body = ("{\"data\":[" + tickets + "]}").getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(status, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        expo.start();
        String url = "http://127.0.0.1:" + expo.getAddress().getPort() + "/";
        pusher = new AlarmSchedulePusher(tokens, planner, new ExpoPushNotificationService(tokens, json, true, url, ""));
        user = users.save(User.builder().id("push-alarm").keycloakId("kc-push-alarm").email("push-alarm@example.test")
                .firstName("Test").lastName("User").username("push-alarm").active(true).build());
        tokenService.register(user, "ExponentPushToken[phone]");
        tokenService.register(user, "ExponentPushToken[tablet]");
        wakeUpAt(LocalTime.of(7, 0));
    }

    @AfterEach
    void tearDown() {
        expo.stop(0);
    }

    private void wakeUpAt(LocalTime time) {
        preferences.save(new AlarmPreferenceDto(null, null, true, time, List.of(), false, List.of(), "UTC", null, null),
                user.getId());
    }

    @Test
    void everyRegisteredDeviceGetsTheScheduleWithoutANotification() {
        pusher.pushIfChanged(user, NIGHT);

        JsonNode messages = requests.getFirst();
        assertEquals(List.of("ExponentPushToken[phone]", "ExponentPushToken[tablet]"),
                messages.findValuesAsText("to").stream().sorted().toList());
        JsonNode message = messages.get(0);
        assertFalse(message.has("title") || message.has("body"));
        JsonNode data = message.get("data");
        assertEquals("kc-push-alarm", data.get("owner").asText());
        assertEquals(7, data.get("alarms").size());
        JsonNode first = data.get("alarms").get(0);
        assertEquals(NIGHT.plusSeconds(4 * 3600).toEpochMilli(), first.get("due").asLong());
        assertEquals(9, data.get("options").get(first.get("options").asInt()).get("snoozeMinutes").asInt());
    }

    @Test
    void onlyAChangedScheduleIsPushedAgain() {
        pusher.pushIfChanged(user, NIGHT);
        pusher.pushIfChanged(user, NIGHT.plusSeconds(15));
        assertEquals(1, requests.size());

        wakeUpAt(LocalTime.of(8, 0));
        pusher.pushIfChanged(user, NIGHT.plusSeconds(30));
        assertEquals(2, requests.size());

        handled.record("wake:" + DAY, AlarmHandledAction.SKIPPED, user.getId());
        pusher.pushIfChanged(user, NIGHT.plusSeconds(45));
        assertEquals(3, requests.size());
        assertEquals(6, requests.getLast().get(0).get("data").get("alarms").size());
    }

    @Test
    void aRefusedPushIsTriedAgainAfterAWhile() {
        status = 500;
        pusher.pushIfChanged(user, NIGHT);
        pusher.pushIfChanged(user, NIGHT.plusSeconds(15));
        assertEquals(1, requests.size());
        pusher.pushIfChanged(user, NIGHT.plusSeconds(300));
        assertEquals(2, requests.size());
    }

    @Test
    void aLongScheduleIsCutToWhatAPushHoldsAndSaysHowFarItReaches() throws IOException {
        List<UpcomingAlarm> many = IntStream.range(0, 60).mapToObj(index -> new UpcomingAlarm(
                "alarm:task:00000000-0000-0000-0000-000000000000:" + index, NIGHT.plusSeconds(60L * (index + 1)),
                UpcomingAlarmSource.TASK, "مهمة ".repeat(30), "Task alarm", "/tasks", null, null,
                AlarmOptions.DEFAULTS)).toList();

        AlarmPushPayload payload = AlarmPushPayload.of(new UpcomingAlarmsResponse(NIGHT, NIGHT.plusSeconds(7200), many));

        assertTrue(json.writeValueAsBytes(payload.data("owner", NIGHT)).length < 3500);
        assertFalse(payload.alarms().isEmpty());
        assertTrue(payload.until().isBefore(many.get(payload.alarms().size()).at()));
        assertFalse(payload.until().isBefore(payload.alarms().getLast().at()));
    }
}
