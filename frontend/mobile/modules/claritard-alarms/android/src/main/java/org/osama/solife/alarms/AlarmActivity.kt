package org.osama.solife.alarms

import android.app.Activity
import android.os.Bundle
import android.view.*
import android.widget.*

class AlarmActivity : Activity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or
            WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)
    }

    override fun onResume() {
        super.onResume()
        val alarm = Schedule.current(this) ?: return finish()
        val options = alarm.getJSONObject("options")
        val panel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(48, 48, 48, 48)
        }
        fun resolve(snooze: Boolean) {
            Schedule.finish(this, alarm.getString("key"), snooze)
            finishAndRemoveTask()
        }
        panel.addView(TextView(this).apply {
            text = alarm.getString("title")
            textSize = 28f
            maxLines = 4
            gravity = Gravity.CENTER
        })
        if (alarm.optInt("count") < options.getInt("maxSnoozes")) {
            panel.addView(Button(this).apply {
                text = "Snooze ${options.getInt("snoozeMinutes")} min"
                setOnClickListener { resolve(true) }
            })
        }
        val phrase = EditText(this).apply { hint = "Type I am awake"; setSingleLine() }
        val challenge = options.getString("challenge") == "PHRASE"
        if (challenge) panel.addView(phrase)
        panel.addView(Button(this).apply {
            text = "Dismiss"
            setOnClickListener {
                if (!challenge || phrase.text.toString().trim() == "I am awake") resolve(false)
                else phrase.error = "Type I am awake"
            }
        })
        setContentView(panel)
    }
}
