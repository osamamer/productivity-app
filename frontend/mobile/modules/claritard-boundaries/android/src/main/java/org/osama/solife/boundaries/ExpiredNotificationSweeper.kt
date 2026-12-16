package org.osama.solife.boundaries

import android.app.AlarmManager
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.util.Log
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.time.Instant
import java.util.Locale
import java.util.TimeZone

/**
 * Dismisses our own active Android notifications whose `expiresAt` has passed, and schedules a
 * lightweight native AlarmManager wakeup for the soonest upcoming `expiresAt` so stale check-ups
 * and session notices clear even while the app is closed.
 */
object ExpiredNotificationSweeper {
    private const val TAG = "ExpiredNotifSweeper"
    private const val REQUEST_CODE = 7419

    fun sweep(context: Context, now: Long = System.currentTimeMillis()) {
        val manager = context.getSystemService(NotificationManager::class.java) ?: return
        val active = try {
            manager.activeNotifications
        } catch (e: Exception) {
            Log.w(TAG, "Could not read active notifications", e)
            return
        }
        var nextExpiry: Long? = null
        for (sbn in active) {
            val expiresAtMs = extractExpiresAtMs(sbn.notification.extras) ?: continue
            if (expiresAtMs <= now) {
                manager.cancel(sbn.tag, sbn.id)
            } else if (nextExpiry == null || expiresAtMs < nextExpiry) {
                nextExpiry = expiresAtMs
            }
        }
        scheduleNext(context, nextExpiry)
    }

    private fun extractExpiresAtMs(extras: Bundle?): Long? {
        if (extras == null) return null
        val direct = extras.getString("expiresAt")
        if (!direct.isNullOrEmpty()) return parseIsoInstant(direct)
        val body = extras.getString("body")
        if (!body.isNullOrEmpty()) {
            try {
                val raw = JSONObject(body).optString("expiresAt", "")
                if (raw.isNotEmpty()) return parseIsoInstant(raw)
            } catch (_: Exception) {
                // Non-JSON notification body.
            }
        }
        return null
    }

    private fun parseIsoInstant(raw: String): Long? {
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Instant.parse(raw).toEpochMilli()
            } else {
                val normalized = raw.replace(Regex("\\.\\d+Z$"), "Z")
                SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).apply {
                    timeZone = TimeZone.getTimeZone("UTC")
                }.parse(normalized)?.time
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun scheduleNext(context: Context, triggerAtMs: Long?) {
        val alarms = context.getSystemService(AlarmManager::class.java) ?: return
        val pending = PendingIntent.getBroadcast(
            context,
            REQUEST_CODE,
            Intent(context, ExpiredNotificationReceiver::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        alarms.cancel(pending)
        if (triggerAtMs == null) return
        try {
            alarms.setAndAllowWhileIdle(AlarmManager.RTC, triggerAtMs, pending)
        } catch (e: Exception) {
            Log.w(TAG, "Could not schedule expired notification sweep", e)
        }
    }
}

class ExpiredNotificationReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        ExpiredNotificationSweeper.sweep(context.applicationContext)
    }
}
