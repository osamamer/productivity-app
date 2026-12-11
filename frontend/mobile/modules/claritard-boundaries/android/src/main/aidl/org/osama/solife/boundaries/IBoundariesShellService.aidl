package org.osama.solife.boundaries;

// Runs inside the privileged process Shizuku spawns (adb-shell UID). Kept deliberately tiny -
// a couple of shell operations, plus the destroy method Shizuku's own server expects.
interface IBoundariesShellService {

    void destroy() = 16777114; // Reserved transaction id Shizuku's server calls to stop the service.

    boolean forceStopPackage(String packageName) = 1;

    // Adds the given flattened component to Settings.Secure enabled_accessibility_services
    // (keeping any already enabled) and turns accessibility on. Returns true if the setting
    // reads back containing the component afterwards.
    boolean enableAccessibilityService(String flattenedComponent) = 2;

    // Same as `adb shell cmd notification allow_listener <component>`. Returns true on success.
    boolean allowNotificationListener(String flattenedComponent) = 3;

    // Removes the given flattened component from Settings.Secure enabled_accessibility_services
    // (keeping every other service on) so apps that distrust any enabled accessibility service
    // stop seeing it. Returns true if the setting reads back without the component afterwards.
    boolean disableAccessibilityService(String flattenedComponent) = 4;

    // The package owning the current focus, read from `dumpsys window` (falling back to
    // `dumpsys activity`). Empty string when it can't be determined (screen off, lockscreen,
    // dumpsys shape changed).
    String getFocusedPackage() = 5;
}
