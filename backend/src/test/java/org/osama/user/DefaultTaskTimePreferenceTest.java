package org.osama.user;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalTime;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class DefaultTaskTimePreferenceTest {
    @Autowired private UserService userService;
    @Autowired private UserRepository userRepository;
    @Autowired private ObjectMapper objectMapper;

    @Test
    void defaultsToTenInTheMorning() {
        String userId = saveUser();

        assertEquals(LocalTime.of(10, 0), userRepository.findById(userId).orElseThrow().getDefaultTaskTime());
        assertEquals(LocalTime.of(10, 0), UserController.UserPreferencesResponse
                .from(userRepository.findById(userId).orElseThrow()).defaultTaskTime());
    }

    @Test
    void savesAChosenTimeAndLeavesItAloneWhenOmitted() throws Exception {
        String userId = saveUser();

        userService.updatePreferences(userId, update("{\"defaultTaskTime\":\"08:30\"}"));
        userService.updatePreferences(userId, update("{\"homeDayEndHour\":2}"));

        assertEquals(LocalTime.of(8, 30), userRepository.findById(userId).orElseThrow().getDefaultTaskTime());
    }

    private UserPreferenceUpdates update(String json) throws Exception {
        return objectMapper.readValue(json, UserPreferenceUpdates.class);
    }

    private String saveUser() {
        String id = UUID.randomUUID().toString();
        userRepository.save(User.builder()
                .id(id)
                .email(id + "@test.com")
                .firstName("Default task")
                .lastName("Time")
                .username(id)
                .active(true)
                .build());
        return id;
    }
}
