package expo.modules.alarmengine

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.Log

/** Rings until the mission is done (FR-AL-08 to FR-AL-12). There is no other way to stop it. */
class AlarmRingingService : Service() {
  private val handler = Handler(Looper.getMainLooper())
  private var player: MediaPlayer? = null
  private var vibrator: Vibrator? = null
  private var focus: AudioFocusRequest? = null
  private var startedAt = 0L
  private var quietUntil = 0L

  private val volumeStep = object : Runnable {
    override fun run() {
      val current = player ?: return
      val volume = currentVolume()
      current.setVolume(volume, volume)
      handler.postDelayed(this, 500L)
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    running = this
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val ring = AlarmStore.ring(this)
    showNotification(ring)
    if (ring == null || ring.snoozed) {
      finish()
      return START_NOT_STICKY
    }
    if (player == null) startSound(ring)
    if (vibrator == null && ring.alarm.vibration) startVibration()
    // If Android closes the app while it rings, the alarm comes back.
    return START_STICKY
  }

  override fun onDestroy() {
    silence()
    if (running === this) running = null
    super.onDestroy()
  }

  /** 20% to 100% over a minute; 30% while the user is busy with the mission. */
  private fun currentVolume(): Float {
    val now = System.currentTimeMillis()
    if (now < quietUntil) return AlarmStore.value(this, "missionVolume", 30) / 100f
    val from = AlarmStore.value(this, "rampStart", 20)
    val to = AlarmStore.value(this, "rampEnd", 100)
    val seconds = AlarmStore.value(this, "rampSeconds", 60).coerceAtLeast(1)
    val share = ((now - startedAt) / 1000f / seconds).coerceIn(0f, 1f)
    return (from + (to - from) * share) / 100f
  }

  private fun startSound(ring: Ring) {
    val attributes = AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_ALARM)
      .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
      .build()
    raiseLowVolume()
    val audio = getSystemService(AudioManager::class.java)
    focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(attributes).build()
      .also { audio.requestAudioFocus(it) }
    startedAt = System.currentTimeMillis()

    val chosen = Uri.parse("android.resource://$packageName/${soundResource(ring.alarm.sound)}")
    player = play(chosen, attributes) ?: play(android.provider.Settings.System.DEFAULT_ALARM_ALERT_URI, attributes)
    handler.removeCallbacks(volumeStep)
    handler.post(volumeStep)
  }

  private fun play(uri: Uri, attributes: AudioAttributes): MediaPlayer? {
    val next = MediaPlayer()
    return try {
      next.setAudioAttributes(attributes)
      next.setWakeMode(this, PowerManager.PARTIAL_WAKE_LOCK)
      next.setDataSource(this, uri)
      next.isLooping = true
      next.prepare()
      val volume = currentVolume()
      next.setVolume(volume, volume)
      next.start()
      next
    } catch (error: Exception) {
      Log.e("AlarmEngine", "Sound failed", error)
      next.release()
      null
    }
  }

  private fun soundResource(name: String): Int = when (name) {
    "soft-chimes" -> R.raw.soft_chimes
    "birdsong" -> R.raw.birdsong
    "rising-tone" -> R.raw.rising_tone
    "classic-beep" -> R.raw.classic_beep
    "strong-bell" -> R.raw.strong_bell
    else -> R.raw.morning_bell
  }

  /** FR-AL-09: a very low alarm volume is raised while ringing, and put back afterwards. */
  private fun raiseLowVolume() {
    try {
      val audio = getSystemService(AudioManager::class.java)
      val now = audio.getStreamVolume(AudioManager.STREAM_ALARM)
      val floor = audio.getStreamMaxVolume(AudioManager.STREAM_ALARM) * AlarmStore.value(this, "volumeFloor", 60) / 100
      if (now >= floor) return
      if (AlarmStore.volumeBefore(this) < 0) AlarmStore.saveVolumeBefore(this, now)
      audio.setStreamVolume(AudioManager.STREAM_ALARM, floor, 0)
    } catch (error: SecurityException) {
      Log.w("AlarmEngine", "Alarm volume is locked by Do Not Disturb", error)
    }
  }

  private fun startVibration() {
    val target = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      getSystemService(VibratorManager::class.java).defaultVibrator
    } else {
      @Suppress("DEPRECATION")
      getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
    }
    vibrator = target
    @Suppress("DEPRECATION")
    target.vibrate(
      VibrationEffect.createWaveform(longArrayOf(0, 600, 900), 0),
      AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build(),
    )
  }

  private fun silence() {
    handler.removeCallbacks(volumeStep)
    player?.let {
      try {
        it.stop()
      } catch (_: IllegalStateException) {
        // it had not started
      }
      it.release()
    }
    player = null
    vibrator?.cancel()
    vibrator = null
    focus?.let { getSystemService(AudioManager::class.java).abandonAudioFocusRequest(it) }
    focus = null
    restoreVolume(this)
  }

  private fun finish() {
    silence()
    stopForeground(STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  private fun showNotification(ring: Ring?) {
    val channel = NotificationChannel(CHANNEL, AlarmStore.text(this, "channel").ifEmpty { "Alarms" }, NotificationManager.IMPORTANCE_HIGH)
    channel.setSound(null, null) // the service plays the sound itself
    channel.enableVibration(false)
    channel.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    channel.setBypassDnd(true)
    getSystemService(NotificationManager::class.java).createNotificationChannel(channel)

    val open = PendingIntent.getActivity(
      this,
      1,
      Intent(this, AlarmRingActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val title = ring?.alarm?.label?.ifEmpty { null } ?: AlarmStore.text(this, "title").ifEmpty { "Alarm" }
    val notification = Notification.Builder(this, CHANNEL)
      .setSmallIcon(R.drawable.alarm_engine_icon)
      .setContentTitle(title)
      .setContentText(ring?.alarm?.missionText ?: "")
      .setCategory(Notification.CATEGORY_ALARM)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setContentIntent(open)
      .setFullScreenIntent(open, true)
      .build()

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      try {
        startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SYSTEM_EXEMPTED)
      } catch (error: Exception) {
        // Allowed only while the app may set exact alarms (PI-01 fallback).
        startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
      }
    } else {
      startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
    }
  }

  companion object {
    private const val CHANNEL = "alarms"
    private const val NOTIFICATION_ID = 4001

    @Volatile
    private var running: AlarmRingingService? = null

    fun stop(context: Context) {
      val service = running
      if (service != null) service.handler.post { service.finish() }
      else context.stopService(Intent(context, AlarmRingingService::class.java))
    }

    /** FR-AL-12: quieter while the user works on the mission, full again after 30 quiet seconds. */
    fun missionInput(context: Context) {
      running?.quietUntil = System.currentTimeMillis() + AlarmStore.value(context, "noInputSeconds", 30) * 1000L
    }

    fun restoreVolume(context: Context) {
      val before = AlarmStore.volumeBefore(context)
      if (before < 0) return
      try {
        context.getSystemService(AudioManager::class.java).setStreamVolume(AudioManager.STREAM_ALARM, before, 0)
      } catch (_: SecurityException) {
        // Do Not Disturb locks the volume; the user's own level is kept in that case.
      }
      AlarmStore.saveVolumeBefore(context, -1)
    }
  }
}
