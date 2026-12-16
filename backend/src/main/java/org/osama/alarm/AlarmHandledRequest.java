package org.osama.alarm;

public record AlarmHandledRequest(String key, AlarmHandledAction action) {
}
