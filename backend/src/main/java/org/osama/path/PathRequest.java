package org.osama.path;

/**
 * Create or update a path. On update a null field is left as it is. A path may be created without a
 * signal; it then has an empty one until stats are added.
 */
public record PathRequest(String name, String color, String icon, Boolean paused, Integer displayOrder,
                          SignalRequest signal) {
}
