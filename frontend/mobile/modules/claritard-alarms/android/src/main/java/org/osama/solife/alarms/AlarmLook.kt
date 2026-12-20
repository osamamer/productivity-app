package org.osama.solife.alarms

import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.util.Log
import org.json.JSONObject

/**
 * The app's colors and font for the ringing screen, which shows without the app's JavaScript. The colors are the
 * ones the app last stored through Boundaries' setAppearance (BoundaryAppearance reads the same preferences).
 */
class AlarmLook(private val context: Context) {
    private val stored = context.getSharedPreferences("boundaries_appearance", Context.MODE_PRIVATE)
        .getString("appearance", null)?.let {
            try { JSONObject(it) } catch (e: Exception) {
                Log.w("ClaritardAlarms", "Stored appearance is unreadable; using the default", e)
                null
            }
        }
    val background = color("background", "#1E2124")
    val surface = color("surface", "#30343A")
    val text = color("text", "#FFFFFF")
    val accent = color("accent", "#A395F2")
    val onAccent = color("onAccent", "#111827")
    val muted = alpha(text, 0.7f)
    val border = alpha(text, 0.12f)
    val light = Color.luminance(background) > 0.5f
    val regular = font("assets_interregular", "sans-serif")
    val semiBold = font("assets_intersemibold", "sans-serif-medium")

    private fun color(key: String, fallback: String): Int = try {
        Color.parseColor(stored?.optString(key).takeUnless { it.isNullOrEmpty() } ?: fallback)
    } catch (e: IllegalArgumentException) {
        Log.w("ClaritardAlarms", "Stored color is unreadable: $key", e)
        Color.parseColor(fallback)
    }

    // Release builds carry the app's Inter files as raw resources; in a development build they come from Metro.
    private fun font(resource: String, fallback: String): Typeface {
        val id = context.resources.getIdentifier(resource, "raw", context.packageName)
        if (id != 0) {
            try {
                val file = context.cacheDir.resolve("$resource.otf")
                if (!file.exists()) context.resources.openRawResource(id).use { input ->
                    file.outputStream().use { input.copyTo(it) }
                }
                return Typeface.createFromFile(file)
            } catch (e: Exception) {
                Log.w("ClaritardAlarms", "Could not load $resource; using the system font", e)
            }
        }
        return Typeface.create(fallback, Typeface.NORMAL)
    }

    fun rounded(fill: Int, radius: Float, stroke: Int? = null) = GradientDrawable().apply {
        setColor(fill)
        cornerRadius = radius
        stroke?.let { setStroke((context.resources.displayMetrics.density).toInt().coerceAtLeast(1), it) }
    }

    fun pressable(fill: Int, radius: Float, ripple: Int, stroke: Int? = null) =
        RippleDrawable(ColorStateList.valueOf(alpha(ripple, 0.18f)), rounded(fill, radius, stroke), rounded(Color.WHITE, radius))

    companion object {
        fun alpha(color: Int, amount: Float) = (color and 0x00FFFFFF) or ((amount * 255).toInt() shl 24)
    }
}
