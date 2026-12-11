package org.osama.solife.boundaries

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat

/**
 * The one thing that tells the user boundaries are off because a step-aside app is open: the
 * accessibility service is disabled in that state, so nothing else is enforcing or visible.
 */
object StepAsideNotification {
    private const val CHANNEL = "claritard_boundaries_step_aside"
    private const val NOTIFICATION_ID = 4245

    fun show(context: Context, packageName: String) {
        if (packageName.isEmpty()) return
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        if (!manager.areNotificationsEnabled()) return
        if (Build.VERSION.SDK_INT >= 33
            && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return

        if (Build.VERSION.SDK_INT >= 26 && manager.getNotificationChannel(CHANNEL) == null) {
            manager.createNotificationChannel(NotificationChannel(
                CHANNEL, "Boundaries paused", NotificationManager.IMPORTANCE_LOW,
            ).apply { setShowBadge(false) })
        }
        val notification = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(android.R.drawable.ic_lock_lock)
            .setContentTitle("Boundaries paused")
            .setContentText("${labelFor(context, packageName)} is open - boundaries turn back on when you leave it")
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
        manager.notify(NOTIFICATION_ID, notification)
    }

    fun clear(context: Context) {
        context.getSystemService(NotificationManager::class.java)?.cancel(NOTIFICATION_ID)
    }

    private fun labelFor(context: Context, packageName: String): String = try {
        val pm = context.packageManager
        pm.getApplicationLabel(pm.getApplicationInfo(packageName, 0)).toString()
    } catch (e: Exception) {
        packageName
    }
}
