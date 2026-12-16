package org.osama.solife.boundaries

import android.content.ComponentName
import android.content.Context
import android.os.SystemClock
import android.util.Log

/**
 * The automatic "step aside" that keeps banking-style apps happy. While a package on the
 * user-picked list (BoundariesPrefs.getStepAsidePackages) is in the foreground, this app's
 * accessibility service is removed from Settings.Secure `enabled_accessibility_services` through
 * the Shizuku shell process - the only non-root way - so apps that distrust any enabled
 * accessibility service stop complaining. Once the step-aside app has been away from the focus
 * for a few polls, the service is put back. Step-aside apps are never blocked, regardless of
 * state or of any rule on them.
 *
 * State machine (persisted in BoundariesPrefs so it survives process death):
 * NONE -> (step-aside app in front) -> PENDING -> (shell confirms the setting lost the service)
 * -> ACTIVE -> (three consecutive focus polls without a step-aside app) -> re-enabled -> NONE.
 *
 * PENDING never disables enforcement - the service is still on then - so a step-aside that
 * cannot be confirmed only costs the banks' warnings, never the boundaries themselves. A PENDING
 * older than PENDING_TIMEOUT_MS is dropped quietly.
 *
 * Race and debounce notes (the parts a test would not catch, kept deliberate):
 *  - The disable fires from the first window event of the step-aside app, before it finishes
 *    drawing, but a bank can still check for accessibility services in onCreate before that
 *    event is delivered; while the service is still enabled there is nothing earlier to hook
 *    into without root.
 *  - While PENDING the still-running accessibility service calls [shouldStepAsideFor] on every
 *    event, retrying the disable after RETRY_DEBOUNCE_MS - this covers Shizuku's binder being
 *    mid-(re)bind when the bank opened. The retry only fires for the package that started it.
 *  - Resuming needs AWAY_POLLS_TO_RESUME consecutive polls (POLL_INTERVAL_MS apart) with a
 *    non-step-aside focus, so switching away to answer a message and back doesn't flap the
 *    system setting. An unknown focus (screen off, lockscreen, Shizuku down) resets the streak
 *    instead of burning it, and never resumes on its own.
 *  - After a reboot nothing is in front, so [onBoot] resumes immediately instead of polling.
 */
object StepAsideController {

    private const val TAG = "StepAside"

    /** Gap between focus polls while stepped aside (set by StepAsideAlarm). */
    const val POLL_INTERVAL_MS = 10_000L

    /** Consecutive polls with a non-step-aside focus before the service comes back. */
    const val AWAY_POLLS_TO_RESUME = 3

    /** How long PENDING may keep retrying the disable before giving up quietly. */
    private const val PENDING_TIMEOUT_MS = 60_000L

    /** Shortest gap between disable retries while the step-aside app keeps reporting events. */
    private const val RETRY_DEBOUNCE_MS = 5_000L

    @Volatile private var lastDisableAttemptAt = 0L

    private fun flatten(context: Context): String =
        ComponentName(context, BoundariesAccessibilityService::class.java).flattenToString()

    /**
     * Called by the accessibility service for every window event and foreground change. True
     * when [pkg] is on the step-aside list - the service must ignore the event and any rule for
     * it entirely. Enters or maintains the step-aside state as a side effect.
     */
    fun shouldStepAsideFor(context: Context, pkg: String?): Boolean {
        if (pkg == null || pkg == context.packageName) return false
        if (pkg !in BoundariesPrefs.getStepAsidePackages(context)) return false
        when (BoundariesPrefs.getStepAsideState(context)) {
            BoundariesPrefs.STEP_ASIDE_ACTIVE -> {
                if (BoundariesPrefs.getStepAsidePkg(context) != pkg) {
                    BoundariesPrefs.setStepAsidePkg(context, pkg)
                    StepAsideNotification.show(context, pkg)
                }
            }
            BoundariesPrefs.STEP_ASIDE_PENDING -> {
                // The alarm usually enforces the timeout, but events keep flowing even when
                // alarms are deferred - give up from here too so a Shizuku-less device doesn't
                // retry forever while the bank stays open.
                if (System.currentTimeMillis() - BoundariesPrefs.getStepAsidePendingSince(context) > PENDING_TIMEOUT_MS) {
                    BoundariesPrefs.clearStepAside(context)
                    StepAsideAlarm.cancel(context)
                } else if (pkg == BoundariesPrefs.getStepAsidePkg(context)
                    && SystemClock.elapsedRealtime() - lastDisableAttemptAt >= RETRY_DEBOUNCE_MS
                ) {
                    disable(context)
                }
            }
            else -> {
                BoundariesPrefs.setStepAsideState(context, BoundariesPrefs.STEP_ASIDE_PENDING)
                BoundariesPrefs.setStepAsidePkg(context, pkg)
                BoundariesPrefs.setStepAsideAway(context, 0)
                BoundariesPrefs.setStepAsidePendingSince(context, System.currentTimeMillis())
                StepAsideAlarm.schedule(context)
                disable(context)
            }
        }
        return true
    }

    private fun disable(context: Context) {
        lastDisableAttemptAt = SystemClock.elapsedRealtime()
        ShizukuBridge.disableAccessibilityService(flatten(context)) { ok ->
            if (BoundariesPrefs.getStepAsideState(context) != BoundariesPrefs.STEP_ASIDE_PENDING) return@disableAccessibilityService
            if (ok == true) {
                BoundariesPrefs.setStepAsideState(context, BoundariesPrefs.STEP_ASIDE_ACTIVE)
                BoundariesPrefs.setStepAsideAway(context, 0)
                StepAsideNotification.show(context, BoundariesPrefs.getStepAsidePkg(context))
            }
            // On failure the state stays PENDING and the alarm or the still-running service retry.
        }
    }

    /** One focus check, from the alarm, an unlock (USER_PRESENT) or the Boundaries screen. */
    fun poll(context: Context) {
        when (BoundariesPrefs.getStepAsideState(context)) {
            BoundariesPrefs.STEP_ASIDE_NONE -> StepAsideAlarm.cancel(context)
            BoundariesPrefs.STEP_ASIDE_PENDING -> pollPending(context)
            BoundariesPrefs.STEP_ASIDE_ACTIVE -> pollActive(context)
        }
    }

    private fun pollPending(context: Context) {
        val since = BoundariesPrefs.getStepAsidePendingSince(context)
        if (System.currentTimeMillis() - since > PENDING_TIMEOUT_MS) {
            BoundariesPrefs.clearStepAside(context)
            StepAsideAlarm.cancel(context)
            return
        }
        ShizukuBridge.getFocusedPackage { focused ->
            if (BoundariesPrefs.getStepAsideState(context) != BoundariesPrefs.STEP_ASIDE_PENDING) return@getFocusedPackage
            if (focused == null) {
                StepAsideAlarm.schedule(context)
                return@getFocusedPackage
            }
            if (focused in BoundariesPrefs.getStepAsidePackages(context)) {
                disable(context) // Still banking: retry the write.
            } else {
                // The app left before the disable landed; nothing was turned off.
                BoundariesPrefs.clearStepAside(context)
                StepAsideAlarm.cancel(context)
            }
        }
    }

    private fun pollActive(context: Context) {
        ShizukuBridge.getFocusedPackage { focused ->
            if (BoundariesPrefs.getStepAsideState(context) != BoundariesPrefs.STEP_ASIDE_ACTIVE) return@getFocusedPackage
            if (focused == null) {
                // Screen off, lockscreen or Shizuku down: don't burn the away-streak blind.
                BoundariesPrefs.setStepAsideAway(context, 0)
                StepAsideAlarm.schedule(context)
                return@getFocusedPackage
            }
            if (focused in BoundariesPrefs.getStepAsidePackages(context)) {
                BoundariesPrefs.setStepAsideAway(context, 0)
                StepAsideAlarm.schedule(context)
                return@getFocusedPackage
            }
            val away = BoundariesPrefs.getStepAsideAway(context) + 1
            BoundariesPrefs.setStepAsideAway(context, away)
            if (away >= AWAY_POLLS_TO_RESUME) resume(context) else StepAsideAlarm.schedule(context)
        }
    }

    /** Puts the accessibility service back and clears the step-aside once the write is confirmed. */
    fun resume(context: Context) {
        ShizukuBridge.enableAccessibilityService(flatten(context)) { ok ->
            if (BoundariesPrefs.getStepAsideState(context) == BoundariesPrefs.STEP_ASIDE_NONE) return@enableAccessibilityService
            if (ok == true) {
                BoundariesPrefs.clearStepAside(context)
                StepAsideAlarm.cancel(context)
                StepAsideNotification.clear(context)
            } else {
                StepAsideAlarm.schedule(context) // Retry; the away-streak is already at threshold.
            }
        }
    }

    /** After a reboot nothing is in front, so a persisted step-aside can come back immediately. */
    fun onBoot(context: Context) {
        if (BoundariesPrefs.getStepAsideState(context) != BoundariesPrefs.STEP_ASIDE_NONE) {
            resume(context)
        }
    }
}
