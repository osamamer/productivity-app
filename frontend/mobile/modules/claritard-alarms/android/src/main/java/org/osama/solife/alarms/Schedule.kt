package org.osama.solife.alarms

import android.app.*
import android.content.*
import android.os.Build
import org.json.JSONArray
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
        val now = System.currentTimeMillis()
        val next = items(c).filter { it.optInt("count") > 0 || it.getLong("due") <= now }.associateBy { it.getString("key") }.toMutableMap()
        val parser = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssXXX", Locale.US)
        for (index in 0 until data.length()) {
            val alarm = data.getJSONObject(index)
            val key = alarm.getString("key")
            if (key in pending || key in confirmed || key in next) continue
            val at = alarm.getString("at").replace(Regex("[.][0-9]+"), "")
            val time = parser.parse(at)?.time ?: continue
            next[key] = alarm.put("due", time)
        }
        store.edit().putStringSet("pending", pending).putString("items", JSONArray(next.values.sortedBy { it.getLong("due") }).toString()).commit()
        schedule(c)
        return pending.toList()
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
