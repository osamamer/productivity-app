package org.osama.solife.alarms

import android.app.*
import android.content.*
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONArray

class AlarmsModule : Module() {
    private val context get() = requireNotNull(appContext.reactContext)
    override fun definition() = ModuleDefinition {
        Name("ClaritardAlarms")
        AsyncFunction("sync") { owner: String, data: String?, confirmed: List<String> ->
            Schedule.sync(context, owner, data?.let { JSONArray(it) }, confirmed)
        }
        Function("access") {
            when {
                !Schedule.exact(context) -> "exact"
                Build.VERSION.SDK_INT >= 34 && !context.getSystemService(NotificationManager::class.java).canUseFullScreenIntent() -> "screen"
                else -> "ready"
            }
        }
        Function("settings") {
            val action = if (!Schedule.exact(context)) Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM
                else Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT
            context.startActivity(Intent(action, Uri.parse("package:" + context.packageName))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
    }
}
