package org.osama.solife.alarms

import android.app.*
import android.content.Intent
import android.media.*
import android.os.*
import kotlin.math.*

class RingService : Service() {
    private var track: AudioTrack? = null
    private val handler = Handler(Looper.getMainLooper())
    private var vibrator: Vibrator? = null

    override fun onBind(intent: Intent?) = null
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val alarm = Schedule.current(this) ?: run { stopSelf(); return START_NOT_STICKY }
        if (track != null) return START_STICKY
        val channel = "claritard-alarms"
        val open = PendingIntent.getActivity(this, 0, Intent(this, AlarmActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val builder = if (Build.VERSION.SDK_INT >= 26) {
            getSystemService(NotificationManager::class.java).createNotificationChannel(
                NotificationChannel(channel, "Alarms", NotificationManager.IMPORTANCE_HIGH).apply { setSound(null, null) })
            Notification.Builder(this, channel)
        } else Notification.Builder(this).setPriority(Notification.PRIORITY_MAX)
        startForeground(7192, builder.setSmallIcon(R.drawable.claritard_alarm)
            .setColor(AlarmLook(this).accent)
            .setContentTitle(alarm.getString("title")).setContentText("Tap to snooze or dismiss")
            .setCategory(Notification.CATEGORY_ALARM).setOngoing(true).setContentIntent(open)
            .setFullScreenIntent(open, true).build())
        val options = alarm.getJSONObject("options")
        val attributes = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
        if (options.getBoolean("vibrate")) {
            vibrator = getSystemService(Vibrator::class.java)
            vibrator?.vibrate(longArrayOf(0, 400, 300, 400, 900), 0, attributes)
        }
        val samples = melody(options.getString("sound"))
        val player = AudioTrack.Builder().setAudioAttributes(attributes).setTransferMode(AudioTrack.MODE_STATIC)
            .setAudioFormat(AudioFormat.Builder().setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                .setSampleRate(16000).setEncoding(AudioFormat.ENCODING_PCM_16BIT).build())
            .setBufferSizeInBytes(samples.size * 2).build()
        track = player
        player.write(samples, 0, samples.size)
        player.setLoopPoints(0, samples.size, -1)
        val start = SystemClock.elapsedRealtime()
        val rise = options.getInt("riseSeconds") * 1000L
        fun ramp() {
            val elapsed = SystemClock.elapsedRealtime() - start
            player.setVolume(options.getInt("volume") / 100f * if (rise == 0L) 1f else (elapsed.toFloat() / rise).coerceIn(.08f, 1f))
            if (elapsed < rise) handler.postDelayed({ ramp() }, 200)
        }
        ramp()
        player.play()
        return START_STICKY
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        track?.release()
        vibrator?.cancel()
        super.onDestroy()
    }

    private fun melody(sound: String): ShortArray {
        val notes = when (sound) {
            "PULSE" -> listOf(520, 520, 520)
            "BEACON" -> listOf(960, 640, 960)
            "DAWN" -> listOf(392, 494, 587, 784)
            else -> listOf(660, 880)
        }
        return ShortArray(32000) { i ->
            val t = (i % 6400) / 16000.0
            val frequency = notes.getOrNull(i / 6400) ?: 0
            (27000 * sin(2 * PI * frequency * t) * min(1.0, t * 80) * exp(-10 * t)).toInt().toShort()
        }
    }
}
