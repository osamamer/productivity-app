package org.osama.solife.boundaries

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent

/**
 * Wakes StepAsideReceiver while Boundaries is stepped aside. The accessibility service itself is
 * turned off in that state, so nothing else can watch for the step-aside app leaving the
 * foreground; this alarm (plus the unlock broadcast) is the only thing that can bring it back.
 */
object StepAsideAlarm {
    private const val ALARM_REQUEST_CODE = 4244
    const val ACTION_RECHECK = "org.osama.solife.boundaries.STEP_ASIDE_RECHECK"

    fun schedule(context: Context) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        am.setAndAllowWhileIdle(
            AlarmManager.RTC_WAKEUP,
            System.currentTimeMillis() + StepAsideController.POLL_INTERVAL_MS,
            recheckPendingIntent(context),
        )
    }

    fun cancel(context: Context) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        am.cancel(recheckPendingIntent(context))
    }

    private fun recheckPendingIntent(context: Context): PendingIntent {
        val intent = Intent(context, StepAsideReceiver::class.java).setAction(ACTION_RECHECK)
        return PendingIntent.getBroadcast(
            context,
            ALARM_REQUEST_CODE,
            intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
    }
}
