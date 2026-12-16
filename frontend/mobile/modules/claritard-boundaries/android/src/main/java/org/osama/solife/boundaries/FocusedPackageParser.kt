package org.osama.solife.boundaries

/**
 * Parses the two dumpsys shapes the shell service uses to learn which package owns the focus.
 * Pure so it can be unit-tested; the formats vary enough between Android versions and OEMs that
 * both shapes are tried, newest first. Returns null when no focused package can be read.
 */
object FocusedPackageParser {

    // mCurrentFocus=Window{2a1b3c4 u0 com.example.bank/com.example.bank.MainActivity}
    // The user slot (u0, u10...) is present on most devices but not all, and "StatusBar" or
    // "null" appear without a package - those deliberately don't match.
    private val WINDOW_FOCUS = Regex("""mCurrentFocus=Window\{[^}]*\s+(?:u\d+\s+)?([\w.]+)/""")

    // topResumedActivity=ActivityRecord{... u0 com.example.bank/.MainActivity t123} (Android 10+)
    // or the older "mResumedActivity: ActivityRecord{...}" shape.
    private val ACTIVITY_RESUMED =
        Regex("""(?:topResumedActivity|mResumedActivity)\s*[:=]?\s*ActivityRecord\{[^}]*\s+(?:u\d+\s+)?([\w.]+)/""")

    fun parseWindow(output: String): String? = WINDOW_FOCUS.find(output)?.groupValues?.get(1)

    fun parseActivity(output: String): String? = ACTIVITY_RESUMED.find(output)?.groupValues?.get(1)
}
