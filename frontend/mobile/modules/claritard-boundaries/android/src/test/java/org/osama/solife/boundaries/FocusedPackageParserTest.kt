package org.osama.solife.boundaries

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * The step-aside re-enable only works if the focus can be read from dumpsys reliably; these
 * shapes vary between Android versions and OEMs, so both dumpsys forms and the edge cases are
 * pinned here.
 */
class FocusedPackageParserTest {

    @Test
    fun parsesCurrentFocusLine() {
        assertEquals(
            "com.example.bank",
            FocusedPackageParser.parseWindow("mCurrentFocus=Window{2a1b3c4 u0 com.example.bank/com.example.bank.MainActivity}"),
        )
    }

    @Test
    fun parsesFocusWithoutUserSlot() {
        assertEquals(
            "com.example.bank",
            FocusedPackageParser.parseWindow("mCurrentFocus=Window{2a1b3c4 com.example.bank/.MainActivity}"),
        )
    }

    @Test
    fun parsesMultiDigitUserSlot() {
        assertEquals(
            "com.example.bank",
            FocusedPackageParser.parseWindow("mCurrentFocus=Window{2a1b3c4 u10 com.example.bank/.MainActivity}"),
        )
    }

    @Test
    fun ignoresNullFocusAndStatusBar() {
        assertNull(FocusedPackageParser.parseWindow("mCurrentFocus=null"))
        assertNull(FocusedPackageParser.parseWindow("mCurrentFocus=Window{2a1b3c4 u0 StatusBar}"))
    }

    @Test
    fun parsesResumedActivityLine() {
        assertEquals(
            "com.example.bank",
            FocusedPackageParser.parseActivity("topResumedActivity=ActivityRecord{abc u0 com.example.bank/.MainActivity t123}"),
        )
    }

    @Test
    fun parsesOldResumedActivityLine() {
        assertEquals(
            "com.example.bank",
            FocusedPackageParser.parseActivity("mResumedActivity: ActivityRecord{abc u0 com.example.bank/.MainActivity t123}"),
        )
    }

    @Test
    fun noMatchOnEmptyOutput() {
        assertNull(FocusedPackageParser.parseWindow(""))
        assertNull(FocusedPackageParser.parseActivity(""))
    }
}
