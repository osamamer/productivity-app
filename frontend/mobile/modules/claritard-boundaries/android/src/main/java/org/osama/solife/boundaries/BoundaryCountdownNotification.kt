package org.osama.solife.boundaries

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import kotlin.math.abs

/**
 * A bar that empties as an app's time runs out. Android renders the time left itself, including
 * while the screen is locked; the bar only moves when the notification is posted again, so it is
 * reposted on every step, and stands still while the phone sleeps.
 */
object BoundaryCountdownNotification {
    private const val CHANNEL = "claritard_boundaries_countdown"
    private const val NOTIFICATION_ID = 4242
    private const val BAR_STEPS = 100
    private val posted = mutableMapOf<String, Posted>()

    private class Posted(val deadline: Long, val step: Int)

    /** Rounded up, so the bar is only empty once the time is gone. */
    private fun barStep(leftMs: Long, totalMs: Long): Int =
        if (totalMs <= 0) 0 else ((leftMs * BAR_STEPS + totalMs - 1) / totalMs).coerceIn(0L, BAR_STEPS.toLong()).toInt()

    @Synchronized
    fun update(context: Context, countdowns: Map<String, UsageTracker.Countdown>, labelFor: (String) -> String) {
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        for (pkg in posted.keys.filterNot(countdowns::containsKey)) {
            manager.cancel(pkg, NOTIFICATION_ID)
            posted.remove(pkg)
        }
        if (countdowns.isEmpty() || !manager.areNotificationsEnabled()) return
        if (Build.VERSION.SDK_INT >= 33
            && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return

        if (Build.VERSION.SDK_INT >= 26 && manager.getNotificationChannel(CHANNEL) == null) {
            manager.createNotificationChannel(NotificationChannel(
                CHANNEL, "App limit countdowns", NotificationManager.IMPORTANCE_LOW,
            ).apply { setShowBadge(false) })
        }
        val now = System.currentTimeMillis()
        for ((pkg, countdown) in countdowns) {
            val deadline = countdown.deadline
            val step = barStep(deadline - now, countdown.totalMs)
            if (deadline <= now || posted[pkg]?.let { it.step == step && abs(it.deadline - deadline) < 1_500L } == true) continue
            val notification = NotificationCompat.Builder(context, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_lock_lock)
                .setContentTitle("${labelFor(pkg)} closes in")
                .setWhen(deadline)
                .setShowWhen(true)
                .setProgress(BAR_STEPS, step, false)
                .setUsesChronometer(true)
                .setChronometerCountDown(true)
                .setTimeoutAfter(deadline - now)
                .setOnlyAlertOnce(true)
                .setOngoing(true)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .build()
            manager.notify(pkg, NOTIFICATION_ID, notification)
            posted[pkg] = Posted(deadline, step)
        }
    }

    fun clear(context: Context) = update(context, emptyMap()) { it }
}
