package org.osama.solife.boundaries

import android.content.Context
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/**
 * Today's per-app usage for apps that have limits: foreground minutes, number of opens, and the
 * state of the current "open" (session). Lives in memory in the app process (the accessibility
 * service and the React Native bridge share it) and is persisted to plain SharedPreferences
 * every few seconds, so a process restart loses at most a few seconds of counted time.
 * Resets at local midnight.
 *
 * What counts as an "open": unlocking the app - coming to the foreground while it is locked
 * (after the rule's delay, if it has one). Once unlocked, leaving and coming back as often as you
 * like costs nothing more. With a time per open ([AppRule.sessionMin]) the open lasts until that
 * much time was spent in front, through screen locks, so reopening within it costs no open and no
 * countdown; with [AppRule.countBackground] it runs on the clock from the unlock instead, whatever
 * happens meanwhile (closing the app, the screen locking while music plays). Without one, the app locks
 * again when the phone's screen locks or turns off ([relockAll]). Either way it also locks when it
 * is kicked out ([endSession]).
 *
 * Limitation: a relock is only noticed while the accessibility service runs, so an app left
 * unlocked when the process died stays unlocked until the next screen lock.
 */
object UsageTracker {

    private const val PREFS = "boundaries_usage"
    private const val KEY_STATE = "state"
    private const val SAVE_INTERVAL_MS = 10_000L

    class AppUsage(
        var usedMs: Long = 0,
        var opens: Int = 0,
        var sessionUsedMs: Long = 0,
        var sessionActive: Boolean = false,
        var sessionStartedAt: Long = 0,
        var warned: Boolean = false,
    )

    sealed class Verdict {
        object Allow : Verdict()
        data class Block(val message: String) : Verdict()
        /** Allowed, and this entry just started a new counted open; [message] is shown as a toast. */
        data class NewOpen(val message: String) : Verdict()
        /** Locked, with a delay to wait out before [unlock] may be called. */
        object Delay : Verdict()
    }

    private var day: String = ""
    private val apps = HashMap<String, AppUsage>()
    private var loaded = false
    private var dirty = false
    private var lastSavedAt = 0L

    private fun todayKey(now: Long): String =
        SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(now))

    private fun ensureLoaded(context: Context, now: Long) {
        if (!loaded) {
            loaded = true
            try {
                val raw = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_STATE, null)
                if (raw != null) {
                    val o = JSONObject(raw)
                    day = o.optString("day", "")
                    val a = o.optJSONObject("apps") ?: JSONObject()
                    for (pkg in a.keys()) {
                        val u = a.getJSONObject(pkg)
                        apps[pkg] = AppUsage(
                            usedMs = u.optLong("usedMs"),
                            opens = u.optInt("opens"),
                            sessionUsedMs = u.optLong("sessionUsedMs"),
                            sessionActive = u.optBoolean("sessionActive"),
                            // State saved before opens were timed on the clock has no start.
                            sessionStartedAt = u.optLong("sessionStartedAt", now - u.optLong("sessionUsedMs")),
                            warned = u.optBoolean("warned"),
                        )
                    }
                }
            } catch (e: Exception) {
                apps.clear()
            }
        }
        val today = todayKey(now)
        if (day != today) {
            day = today
            val stillOpen = apps.filterValues { it.sessionActive }
                .mapValues { (_, previous) -> AppUsage(
                    sessionActive = true,
                    sessionStartedAt = previous.sessionStartedAt,
                ) }
            apps.clear()
            apps.putAll(stillOpen)
            dirty = true
        }
    }

    private fun usage(pkg: String) = apps.getOrPut(pkg) { AppUsage() }

    private fun save(context: Context, now: Long, force: Boolean) {
        if (!dirty) return
        if (!force && now - lastSavedAt < SAVE_INTERVAL_MS) return
        val a = JSONObject()
        for ((pkg, u) in apps) {
            a.put(pkg, JSONObject()
                .put("usedMs", u.usedMs)
                .put("opens", u.opens)
                .put("sessionUsedMs", u.sessionUsedMs)
                .put("sessionActive", u.sessionActive)
                .put("sessionStartedAt", u.sessionStartedAt)
                .put("warned", u.warned))
        }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString(KEY_STATE, JSONObject().put("day", day).put("apps", a).toString())
            .apply()
        dirty = false
        lastSavedAt = now
    }

    /** Time left in the current open, or Long.MAX_VALUE when opens have no time limit. */
    private fun sessionLeftMs(u: AppUsage, rule: AppRule, now: Long): Long = when {
        rule.sessionMin == 0 -> Long.MAX_VALUE
        rule.countBackground -> rule.sessionMin * 60_000L - (now - u.sessionStartedAt)
        else -> rule.sessionMin * 60_000L - u.sessionUsedMs
    }

    /** Time spent in the current open as its limit counts it. */
    private fun sessionSpentMs(u: AppUsage, rule: AppRule, now: Long): Long =
        if (rule.sessionMin > 0 && rule.countBackground) now - u.sessionStartedAt else u.sessionUsedMs

    /** When an app's time runs out, and the whole limit that time is part of. */
    data class Countdown(val deadline: Long, val totalMs: Long)

    /** Opens that count background time keep counting there; everything else counts only in front. */
    @Synchronized
    fun countdowns(context: Context, now: Long, foreground: String?, rules: Map<String, AppRule>): Map<String, Countdown> {
        ensureLoaded(context, now)
        val calendar = Calendar.getInstance().apply { timeInMillis = now }
        return buildMap {
            for ((pkg, usage) in apps) {
                val rule = rules[pkg] ?: continue
                if (!usage.sessionActive || !rule.limitsInForceAt(calendar)) continue
                if (pkg != foreground && !rule.countBackground) continue
                val dailyLeft = if (pkg == foreground && rule.dailyLimitMin > 0)
                    rule.dailyLimitMin * 60_000L - usage.usedMs else Long.MAX_VALUE
                val sessionLeft = sessionLeftMs(usage, rule, now)
                val left = minOf(sessionLeft, dailyLeft)
                val limitMin = if (sessionLeft <= dailyLeft) rule.sessionMin else rule.dailyLimitMin
                if (left > 0 && left < Long.MAX_VALUE) put(pkg, Countdown(now + left, limitMin * 60_000L))
            }
        }
    }

    private fun isUnlocked(u: AppUsage, rule: AppRule, now: Long): Boolean =
        u.sessionActive && sessionLeftMs(u, rule, now) > 0

    @Synchronized
    fun isUnlocked(context: Context, rule: AppRule, now: Long): Boolean {
        ensureLoaded(context, now)
        return apps[rule.pkg]?.let { isUnlocked(it, rule, now) } ?: false
    }

    private fun dailyUsedUp(u: AppUsage, rule: AppRule): Boolean =
        rule.dailyLimitMin > 0 && u.usedMs >= rule.dailyLimitMin * 60_000L

    private fun opensUsedUp(u: AppUsage, rule: AppRule): Boolean =
        rule.maxOpens > 0 && u.opens >= rule.maxOpens

    private fun mins(ms: Long): String {
        val m = (ms + 59_999) / 60_000
        return if (m == 1L) "1 min" else "$m min"
    }

    /**
     * Read-only: if [rule]'s app can't be used at all right now (blocked by schedule, daily time
     * used up, or locked and out of opens), the reason; otherwise null.
     */
    @Synchronized
    fun peekBlock(context: Context, rule: AppRule, now: Long, label: String): String? {
        ensureLoaded(context, now)
        val cal = Calendar.getInstance().apply { timeInMillis = now }
        if (rule.isBlockedAt(cal)) return "$label is blocked right now"
        if (!rule.limitsInForceAt(cal)) return null
        val u = apps[rule.pkg] ?: return null
        if (dailyUsedUp(u, rule)) return "$label: daily limit of ${rule.dailyLimitMin} min reached"
        if (!isUnlocked(u, rule, now) && opensUsedUp(u, rule)) return "$label: all ${rule.maxOpens} opens used today"
        return null
    }

    /**
     * Called when [rule]'s app comes to the foreground (or is found in the foreground while
     * locked, e.g. because its limit window just started). Decides whether it may stay: an
     * unlocked app stays for free, a locked one is unlocked now (counting an open) or, when the
     * rule has a delay, gets [Verdict.Delay] and is unlocked later through [unlock].
     */
    @Synchronized
    fun onEnter(context: Context, rule: AppRule, now: Long, label: String): Verdict {
        ensureLoaded(context, now)
        val cal = Calendar.getInstance().apply { timeInMillis = now }
        if (rule.isBlockedAt(cal)) return Verdict.Block("$label is blocked right now")
        if (!rule.limitsInForceAt(cal)) return Verdict.Allow

        val u = usage(rule.pkg)
        if (dailyUsedUp(u, rule)) return Verdict.Block("$label: daily limit of ${rule.dailyLimitMin} min reached")
        if (isUnlocked(u, rule, now)) return Verdict.Allow
        if (opensUsedUp(u, rule)) return Verdict.Block("$label: all ${rule.maxOpens} opens used today")
        if (rule.delaySeconds > 0) return Verdict.Delay
        return unlockNow(context, rule, u, now, label)
    }

    /**
     * The delay for [rule]'s app is over: unlock it and count the open. Checks the limits again,
     * since they may have changed while the countdown ran.
     */
    @Synchronized
    fun unlock(context: Context, rule: AppRule, now: Long, label: String): Verdict {
        ensureLoaded(context, now)
        val cal = Calendar.getInstance().apply { timeInMillis = now }
        if (rule.isBlockedAt(cal)) return Verdict.Block("$label is blocked right now")
        if (!rule.limitsInForceAt(cal)) return Verdict.Allow
        val u = usage(rule.pkg)
        if (dailyUsedUp(u, rule)) return Verdict.Block("$label: daily limit of ${rule.dailyLimitMin} min reached")
        if (isUnlocked(u, rule, now)) return Verdict.Allow
        if (opensUsedUp(u, rule)) return Verdict.Block("$label: all ${rule.maxOpens} opens used today")
        return unlockNow(context, rule, u, now, label)
    }

    private fun unlockNow(context: Context, rule: AppRule, u: AppUsage, now: Long, label: String): Verdict {
        val sessionMs = rule.sessionMin * 60_000L
        u.opens += 1
        u.sessionActive = true
        u.sessionStartedAt = now
        u.sessionUsedMs = 0
        u.warned = false
        dirty = true
        save(context, now, force = true)
        SessionExpiryScheduler.scheduleNext(context, nextTimedSessionExpiry(context, now, BoundariesPrefs.getRules(context)))

        val parts = ArrayList<String>()
        if (rule.maxOpens > 0) parts.add("open ${u.opens} of ${rule.maxOpens}")
        if (sessionMs > 0) {
            val dailyLeft = if (rule.dailyLimitMin > 0) rule.dailyLimitMin * 60_000L - u.usedMs else Long.MAX_VALUE
            parts.add("${mins(minOf(sessionMs, dailyLeft))} this time")
        } else if (rule.dailyLimitMin > 0) {
            parts.add("${mins(rule.dailyLimitMin * 60_000L - u.usedMs)} left today")
        }
        return if (parts.isEmpty()) Verdict.Allow else Verdict.NewOpen("$label: " + parts.joinToString(", "))
    }

    /**
     * Called about once a second while [rule]'s app stays in the foreground. Adds [deltaMs] of use
     * (only while the rule's limits are in force) and says whether it has run out.
     * Returns a Block verdict to kick the app out, a NewOpen to show a toast (used for the
     * one-minute warning), or Allow.
     */
    @Synchronized
    fun onTick(context: Context, rule: AppRule, now: Long, deltaMs: Long, label: String): Verdict {
        ensureLoaded(context, now)
        val cal = Calendar.getInstance().apply { timeInMillis = now }
        if (rule.isBlockedAt(cal)) return Verdict.Block("$label is blocked right now")
        if (!rule.limitsInForceAt(cal)) return Verdict.Allow

        val u = usage(rule.pkg)
        if (!u.sessionActive) {
            // Limits just came into force while the app was already open: treat it like opening
            // the app now.
            return onEnter(context, rule, now, label)
        }
        u.usedMs += deltaMs
        u.sessionUsedMs += deltaMs
        dirty = true

        val dailyLeft = if (rule.dailyLimitMin > 0) rule.dailyLimitMin * 60_000L - u.usedMs else Long.MAX_VALUE
        val sessionLeft = sessionLeftMs(u, rule, now)
        val left = minOf(dailyLeft, sessionLeft)

        if (left <= 0) {
            u.sessionActive = false
            save(context, now, force = true)
            SessionExpiryScheduler.scheduleNext(context, nextTimedSessionExpiry(context, now, BoundariesPrefs.getRules(context)))
            return if (dailyLeft <= 0) {
                Verdict.Block("$label: daily limit of ${rule.dailyLimitMin} min reached")
            } else {
                Verdict.Block("$label: time's up for this open")
            }
        }
        save(context, now, force = false)
        if (left <= 60_000 && !u.warned) {
            u.warned = true
            return Verdict.NewOpen("$label: 1 minute left")
        }
        return Verdict.Allow
    }

    /** The app left the foreground; it stays unlocked. */
    @Synchronized
    fun onLeave(context: Context, now: Long) {
        ensureLoaded(context, now)
        save(context, now, force = true)
    }

    /**
     * The screen locked or turned off: every unlocked app locks again, except those whose open has
     * a time limit ([rules]), which stay unlocked until it runs out.
     */
    @Synchronized
    fun relockAll(context: Context, now: Long, rules: Map<String, AppRule>) {
        ensureLoaded(context, now)
        for ((pkg, u) in apps) {
            if (u.sessionActive && (rules[pkg]?.sessionMin ?: 0) == 0) {
                u.sessionActive = false
                dirty = true
            }
        }
        save(context, now, force = true)
        SessionExpiryScheduler.scheduleNext(context, nextTimedSessionExpiry(context, now, rules))
    }

    /** The app was kicked out: its current open is over. */
    @Synchronized
    fun endSession(context: Context, pkg: String, now: Long) {
        ensureLoaded(context, now)
        apps[pkg]?.let {
            it.sessionActive = false
            dirty = true
        }
        save(context, now, force = true)
        SessionExpiryScheduler.scheduleNext(context, nextTimedSessionExpiry(context, now, BoundariesPrefs.getRules(context)))
    }

    /** Opens counting background time expire on the clock, including while the screen is locked or another app is in front. */
    @Synchronized
    fun expireTimedSessions(context: Context, now: Long, rules: Map<String, AppRule>): List<String> {
        ensureLoaded(context, now)
        val calendar = Calendar.getInstance().apply { timeInMillis = now }
        var changed = false
        val expired = apps.mapNotNull { (pkg, usage) ->
            val rule = rules[pkg] ?: return@mapNotNull null
            if (usage.sessionActive && rule.sessionMin > 0 && sessionLeftMs(usage, rule, now) <= 0) {
                usage.sessionActive = false
                dirty = true
                changed = true
                // Expire the open even when its limit window has ended, but do not stop an app
                // while its rule currently allows unrestricted use.
                pkg.takeIf { rule.limitsInForceAt(calendar) }
            } else null
        }
        if (changed) {
            save(context, now, force = true)
            SessionExpiryScheduler.scheduleNext(context, nextTimedSessionExpiry(context, now, rules))
        }
        return expired
    }

    @Synchronized
    fun nextTimedSessionExpiry(context: Context, now: Long, rules: Map<String, AppRule>): Long? {
        ensureLoaded(context, now)
        return apps.mapNotNull { (pkg, usage) ->
            val rule = rules[pkg]
            val minutes = rule?.sessionMin ?: 0
            // Opens counted only in front cannot run out in the background.
            if (usage.sessionActive && minutes > 0 && rule?.countBackground == true) usage.sessionStartedAt + minutes * 60_000L else null
        }.minOrNull()
    }

    /**
     * Today's usage as JSON for the UI: {pkg: {usedMs, opens, sessionUsedMs, sessionActive}}.
     * For an open counting background time, sessionUsedMs is the time since it was unlocked.
     */
    @Synchronized
    fun todayJson(context: Context): String {
        val now = System.currentTimeMillis()
        ensureLoaded(context, now)
        val rules = BoundariesPrefs.getRules(context)
        val o = JSONObject()
        for ((pkg, u) in apps) {
            val rule = rules[pkg]
            val live = if (rule != null) isUnlocked(u, rule, now) else u.sessionActive
            val usedMs = if (rule != null) sessionSpentMs(u, rule, now) else u.sessionUsedMs
            o.put(pkg, JSONObject()
                .put("usedMs", u.usedMs)
                .put("opens", u.opens)
                .put("sessionUsedMs", if (live) usedMs else 0)
                .put("sessionActive", live))
        }
        return o.toString()
    }
}
