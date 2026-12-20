package org.osama.solife.alarms

import android.animation.ObjectAnimator
import android.animation.PropertyValuesHolder
import android.animation.ValueAnimator
import android.app.Activity
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.text.Editable
import android.text.TextUtils
import android.text.TextWatcher
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowInsets
import android.view.WindowManager
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextClock
import android.widget.TextView
import org.json.JSONObject

private const val PHRASE = "I am awake"

/** The ringing screen: drawn natively in the app's theme, so it shows over the lock screen without the app running. */
class AlarmActivity : Activity() {
    private lateinit var look: AlarmLook
    private var pulse: ObjectAnimator? = null

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
            WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
    }

    override fun onResume() {
        super.onResume()
        val alarm = Schedule.current(this) ?: return finish()
        look = AlarmLook(this)
        drawBehindSystemBars()
        setContentView(screen(alarm))
    }

    override fun onPause() {
        pulse?.cancel()
        super.onPause()
    }

    private fun screen(alarm: JSONObject): View {
        val options = alarm.getJSONObject("options")
        val column = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            background = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
                intArrayOf(mix(look.accent, look.background, 0.16f), look.background, look.background))
            setOnApplyWindowInsetsListener { view, insets -> padForInsets(view, insets); insets }
        }
        column.addView(spacer(1f))
        column.addView(bell())
        column.addView(label(alarm.optString("body").ifEmpty { "Alarm" }, 14f, look.accent, look.semiBold), below(28))
        column.addView(TextClock(this).apply {
            format12Hour = "h:mm"
            format24Hour = "HH:mm"
            textSize = 76f
            includeFontPadding = false
            letterSpacing = -0.03f
            typeface = look.semiBold
            setTextColor(look.text)
        }, below(6))
        column.addView(label(alarm.getString("title"), 22f, look.text, look.semiBold).apply {
            maxLines = 3
            ellipsize = TextUtils.TruncateAt.END
        }, below(12))
        column.addView(spacer(1.3f))
        addActions(column, alarm, options)
        return column
    }

    private fun addActions(column: LinearLayout, alarm: JSONObject, options: JSONObject) {
        fun resolve(snooze: Boolean) {
            Schedule.finish(this, alarm.getString("key"), snooze)
            finishAndRemoveTask()
        }
        val dismiss = button("Dismiss", look.accent, look.onAccent) { resolve(false) }
        if (options.getString("challenge") == "PHRASE") {
            enable(dismiss, false)
            column.addView(phraseField { typed -> enable(dismiss, typed == PHRASE) }, wide(0))
        }
        val left = options.getInt("maxSnoozes") - alarm.optInt("count")
        if (left > 0) {
            column.addView(button("Snooze ${options.getInt("snoozeMinutes")} min", look.surface, look.text, look.border) {
                resolve(true)
            }, wide(12))
        }
        column.addView(dismiss, wide(12))
    }

    /** A bell in the accent color with a ring that slowly spreads from it. */
    private fun bell(): View {
        val halo = View(this).apply { background = circle(AlarmLook.alpha(look.accent, 0.22f)) }
        pulse = ObjectAnimator.ofPropertyValuesHolder(halo,
            PropertyValuesHolder.ofFloat(View.SCALE_X, 0.65f, 1f),
            PropertyValuesHolder.ofFloat(View.SCALE_Y, 0.65f, 1f),
            PropertyValuesHolder.ofFloat(View.ALPHA, 1f, 0f)).apply {
            duration = 1800
            repeatCount = ValueAnimator.INFINITE
            start()
        }
        val icon = ImageView(this).apply {
            background = circle(look.accent)
            setImageResource(R.drawable.claritard_alarm)
            setColorFilter(look.onAccent)
            val inset = dp(20)
            setPadding(inset, inset, inset, inset)
        }
        return FrameLayout(this).apply {
            addView(halo, FrameLayout.LayoutParams(dp(132), dp(132), Gravity.CENTER))
            addView(icon, FrameLayout.LayoutParams(dp(76), dp(76), Gravity.CENTER))
        }
    }

    private fun phraseField(onTyped: (String) -> Unit) = EditText(this).apply {
        hint = "Type “$PHRASE” to dismiss"
        setSingleLine()
        textSize = 16f
        typeface = look.regular
        gravity = Gravity.CENTER
        setTextColor(look.text)
        setHintTextColor(look.muted)
        background = look.rounded(look.surface, dp(16).toFloat(), look.border)
        setPadding(dp(16), 0, dp(16), 0)
        addTextChangedListener(object : TextWatcher {
            override fun afterTextChanged(text: Editable) = onTyped(text.toString().trim())
            override fun beforeTextChanged(text: CharSequence?, start: Int, count: Int, after: Int) = Unit
            override fun onTextChanged(text: CharSequence?, start: Int, before: Int, count: Int) = Unit
        })
    }

    private fun button(title: String, fill: Int, ink: Int, stroke: Int? = null, onClick: () -> Unit) =
        label(title, 17f, ink, look.semiBold).apply {
            gravity = Gravity.CENTER
            background = look.pressable(fill, dp(16).toFloat(), ink, stroke)
            isClickable = true
            isFocusable = true
            accessibilityDelegate = ButtonRole
            setOnClickListener { onClick() }
        }

    private fun enable(view: View, on: Boolean) {
        view.isEnabled = on
        view.alpha = if (on) 1f else 0.4f
    }

    private fun label(content: String, size: Float, color: Int, face: android.graphics.Typeface) = TextView(this).apply {
        text = content
        textSize = size
        typeface = face
        gravity = Gravity.CENTER
        setTextColor(color)
    }

    private fun circle(color: Int) = GradientDrawable().apply { shape = GradientDrawable.OVAL; setColor(color) }
    private fun spacer(weight: Float) = View(this).apply { layoutParams = LinearLayout.LayoutParams(1, 0, weight) }
    private fun below(margin: Int) = LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { topMargin = dp(margin) }
    private fun wide(margin: Int) = LinearLayout.LayoutParams(MATCH_PARENT, dp(56)).apply { topMargin = dp(margin) }
    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

    private fun mix(top: Int, base: Int, amount: Float): Int {
        fun channel(of: (Int) -> Int) = (of(top) * amount + of(base) * (1 - amount)).toInt()
        return Color.rgb(channel(Color::red), channel(Color::green), channel(Color::blue))
    }

    @Suppress("DEPRECATION")
    private fun drawBehindSystemBars() {
        window.statusBarColor = Color.TRANSPARENT
        window.navigationBarColor = Color.TRANSPARENT
        var flags = View.SYSTEM_UI_FLAG_LAYOUT_STABLE or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or
            View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
        if (look.light) {
            flags = flags or View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
            if (Build.VERSION.SDK_INT >= 26) flags = flags or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
        }
        window.decorView.systemUiVisibility = flags
    }

    @Suppress("DEPRECATION")
    private fun padForInsets(view: View, insets: WindowInsets) {
        val top: Int
        val bottom: Int
        if (Build.VERSION.SDK_INT >= 30) {
            val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.ime())
            top = bars.top
            bottom = bars.bottom
        } else {
            top = insets.systemWindowInsetTop
            bottom = insets.systemWindowInsetBottom
        }
        view.setPadding(dp(24), top + dp(16), dp(24), bottom + dp(24))
    }
}

private object ButtonRole : View.AccessibilityDelegate() {
    override fun onInitializeAccessibilityNodeInfo(host: View, info: android.view.accessibility.AccessibilityNodeInfo) {
        super.onInitializeAccessibilityNodeInfo(host, info)
        info.className = "android.widget.Button"
    }
}
