package org.osama.alarm;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.persistence.AttributeConverter;
import jakarta.persistence.Converter;
import lombok.extern.slf4j.Slf4j;

/** Stores per-alarm option overrides as a small JSON object; unreadable values count as no override. */
@Slf4j
@Converter
public class AlarmOptionsConverter implements AttributeConverter<AlarmOptions, String> {
    private static final ObjectMapper MAPPER = new ObjectMapper()
            .configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, false);

    @Override
    public String convertToDatabaseColumn(AlarmOptions options) {
        if (options == null || options.isEmpty()) return null;
        try {
            return MAPPER.writeValueAsString(options);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Alarm options could not be written: " + e.getMessage(), e);
        }
    }

    @Override
    public AlarmOptions convertToEntityAttribute(String json) {
        if (json == null || json.isBlank()) return null;
        try {
            return MAPPER.readValue(json, AlarmOptions.class);
        } catch (JsonProcessingException e) {
            log.error("Stored alarm options could not be read, using defaults: {}", e.getMessage(), e);
            return null;
        }
    }
}
