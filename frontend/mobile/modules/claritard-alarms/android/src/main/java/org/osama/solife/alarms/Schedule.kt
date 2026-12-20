package org.osama.solife.alarms

import android.app.*
import android.content.*
import android.os.Build
import android.util.Log
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Locale

object Schedule {
    private fun prefs(c: Context) = c.getSharedPreferences("alarm_schedule", Context.MODE_PRIVATE)
    private fun manager(c: Context) = c.getSystemService(AlarmManager::class.java)
    fun exact(c: Context) = Build.VERSION.SDK_INT < 31 || manager(c).canScheduleExactAlarms()
    private fun items(c: Context): List<JSONObject> {
        val data = JSONArray(prefs(c).getString("items", "[]"))
        return List(data.length()) { data.getJSONObject(it) }
    }

    // Only the earliest ring needs an OS alarm. When it ends, the next one may already be due.
    @Synchronized
    fun sync(c: Context, owner: String, data: JSONArray?, confirmed: List<String>): List<String> {
        val store = prefs(c)
        if (owner.isEmpty() || owner != store.getString("owner", "")) {
            store.edit().clear().putString("owner", owner).commit()
            c.stopService(Intent(c, RingService::class.java))
            schedule(c)
        }
        val pending = store.getStringSet("pending", emptySet()).orEmpty() - confirmed.toSet()
        if (data == null || owner.isEmpty()) return pending.toList()
        val parser = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssXXX", Locale.US)
        val alarms = List(data.length()) { data.getJSONObject(it) }.mapNotNull { alarm ->
            val at = alarm.getString("at").replace(Regex("[.][0-9]+"), "")
            parser.parse(at)?.let { alarm.put("due", it.time) }
        }
        store.edit().putStringSet("pending", pending).commit()
        replace(c, alarms, Long.MAX_VALUE, pending + confirmed)
        return pending.toList()
    }

    /**
     * The schedule the server pushes whenever what will ring changes (AlarmPushPayload), so alarms set on another
     * device ring here without the app being opened. Ignored when it is for another account, or older than the last.
     */
    @Synchronized
    fun receive(c: Context, push: JSONObject) {
        val store = prefs(c)
        val owner = store.getString("owner", "").orEmpty()
        val sentAt = push.getLong("sentAt")
        if (owner.isEmpty() || push.getString("owner") != owner || sentAt < store.getLong("pushedAt", 0)) return
        val options = push.getJSONArray("options")
        val data = push.getJSONArray("alarms")
        val alarms = List(data.length()) { data.getJSONObject(it) }
            .map { it.put("options", options.getJSONObject(it.getInt("options"))) }
        store.edit().putLong("pushedAt", sentAt).commit()
        replace(c, alarms, push.getLong("until"), store.getStringSet("pending", emptySet()).orEmpty())
    }

    /** Swaps in `alarms` up to `until`. What rings or is snoozed stays: a refresh must never silence it. */
    private fun replace(c: Context, alarms: List<JSONObject>, until: Long, handled: Collection<String>) {
        val now = System.currentTimeMillis()
        val next = items(c)
            .filter { it.optInt("count") > 0 || it.getLong("due") <= now || it.getLong("due") > until }
            .associateBy { it.getString("key") }.toMutableMap()
        for (alarm in alarms) {
            val key = alarm.getString("key")
            if (key !in handled && key !in next) next[key] = alarm
        }
        prefs(c).edit().putString("items", JSONArray(next.values.sortedBy { it.getLong("due") }).toString()).commit()
        schedule(c)
    }

    @Synchronized
    fun schedule(c: Context) {
        val intent = PendingIntent.getBroadcast(c, 0, Intent(c, AlarmReceiver::class.java).setAction("ring"),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        manager(c).cancel(intent)
        val next = items(c).firstOrNull() ?: return
        if (exact(c)) manager(c).setAlarmClock(AlarmManager.AlarmClockInfo(next.getLong("due"), null), intent)
    }

    @Synchronized
    fun current(c: Context) = items(c).firstOrNull()?.takeIf { it.getLong("due") <= System.currentTimeMillis() }

    @Synchronized
    fun finish(c: Context, key: String, snooze: Boolean) {
        val alarm = current(c) ?: return
        if (alarm.getString("key") != key) return
        val options = alarm.getJSONObject("options")
        val rest = items(c).drop(1).toMutableList()
        val store = prefs(c)
        val editor = store.edit()
        if (snooze) {
            val count = alarm.optInt("count")
            if (count >= options.getInt("maxSnoozes")) return
            rest.add(alarm.put("count", count + 1).put("due", System.currentTimeMillis() + options.getInt("snoozeMinutes") * 60000L))
        } else {
            editor.putStringSet("pending", store.getStringSet("pending", emptySet()).orEmpty() + key)
        }
        editor.putString("items", JSONArray(rest.sortedBy { it.getLong("due") }).toString()).commit()
        c.stopService(Intent(c, RingService::class.java))
        schedule(c)
    }
}

class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != "ring") return Schedule.schedule(context)
        if (Schedule.current(context) == null) return Schedule.schedule(context)
        val service = Intent(context, RingService::class.java)
        if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(service) else context.startService(service)
    }
}

/** Expo wraps a push's data as JSON text in the `body` extra. Every push of the app passes through here. */
class SchedulePushReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val body = intent.getStringExtra("body") ?: return
        try {
            val push = JSONObject(body)
            if (push.optString("type") == "ALARM_SCHEDULE") Schedule.receive(context, push)
        } catch (e: JSONException) {
            Log.e("ClaritardAlarms", "Could not read a pushed alarm schedule", e)
        }
    }
}
