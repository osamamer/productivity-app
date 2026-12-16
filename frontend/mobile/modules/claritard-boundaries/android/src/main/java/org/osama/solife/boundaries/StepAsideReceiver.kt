package org.osama.solife.boundaries

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Keeps the step-aside state machine moving when the accessibility service can't: it is turned
 * off in the active state, so the alarm polls the focus here instead, and the unlock broadcast
 * re-checks right after a locked stretch (Doze defers alarms, and boundaries must not stay off
 * for a Doze window after the user has moved on to another app).
 */
class StepAsideReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            StepAsideAlarm.ACTION_RECHECK, Intent.ACTION_USER_PRESENT -> StepAsideController.poll(context)
            Intent.ACTION_BOOT_COMPLETED -> StepAsideController.onBoot(context)
        }
    }
}
