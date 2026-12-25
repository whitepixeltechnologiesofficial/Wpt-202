package expo.modules.alarmengine

import android.app.KeyguardManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** The JavaScript side is AlarmEngineModule in src/native/platform.ts. */
class AlarmEngineModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "The app context is not available yet" }

  override fun definition() = ModuleDefinition {
    Name("AlarmEngine")

    Function("configure") { texts: Map<String, String>, values: Map<String, Double> ->
      AlarmStore.configure(context, texts, values)
      // If the app was closed while ringing, the phone's own volume is put back now.
      if (AlarmStore.ring(context) == null) AlarmRingingService.restoreVolume(context)
    }
    Function("sync") { alarms: String -> AlarmScheduler.sync(context, alarms) }
    Function("facts") { -> AlarmStore.facts(context) }
    Function("acknowledge") { seq: Double -> AlarmStore.acknowledge(context, seq.toLong()) }
    Function("stop") { -> AlarmActions.stop(context) }
    Function("snooze") { _: String, until: Double -> AlarmActions.snooze(context, until.toLong()) }
    Function("missionInput") { -> AlarmRingingService.missionInput(context) }

    Function("status") { ->
      val audio = context.getSystemService(AudioManager::class.java)
      val notifications = context.getSystemService(NotificationManager::class.java)
      mapOf(
        "exact" to AlarmScheduler.canBeExact(context),
        "fullScreen" to (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE || notifications.canUseFullScreenIntent()),
        "volumePercent" to
          audio.getStreamVolume(AudioManager.STREAM_ALARM) * 100 / audio.getStreamMaxVolume(AudioManager.STREAM_ALARM).coerceAtLeast(1),
      )
    }

    Function("request") { kind: String ->
      val self = Uri.parse("package:${context.packageName}")
      val intent = when {
        kind == "exact" && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ->
          Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, self)
        kind == "fullScreen" && Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE ->
          Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, self)
        kind == "volume" -> Intent(Settings.ACTION_SOUND_SETTINGS)
        else -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, self)
      }
      open(intent)
    }

    Function("isUnlocked") { -> !context.getSystemService(KeyguardManager::class.java).isKeyguardLocked }

    Function("clear") { ->
      AlarmStore.alarms(context).forEach { AlarmScheduler.cancel(context, it.id) }
      AlarmActions.stop(context)
      AlarmStore.clear(context)
    }
  }

  private fun open(intent: Intent) {
    try {
      context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    } catch (_: Exception) {
      context.startActivity(Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
  }
}
