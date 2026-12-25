package expo.modules.alarmengine

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray

/** Hands alarms to Android's own alarm clock, which rings even in deep sleep (FR-AL-07). */
internal object AlarmScheduler {
  const val ACTION_RING = "expo.modules.alarmengine.RING"
  const val ACTION_SNOOZE_OVER = "expo.modules.alarmengine.SNOOZE_OVER"
  const val EXTRA_ID = "alarm_id"
  private const val SNOOZE_REQUEST = 7001
  private const val LATE_LIMIT_MS = 30 * 60_000L

  private fun manager(context: Context) = context.getSystemService(AlarmManager::class.java)

  fun canBeExact(context: Context): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager(context).canScheduleExactAlarms()

  /** The full list from the app replaces the old one. Sending the same list twice is harmless. */
  fun sync(context: Context, raw: String) {
    val now = System.currentTimeMillis()
    val list = JSONArray(raw)
    val incoming = (0 until list.length()).map { StoredAlarm(list.getJSONObject(it)) }
    val before = AlarmStore.alarms(context)
    // An alarm that is due this very second must not be moved to tomorrow by the app.
    val due = before.filter { it.nextAt in (now - 60_000)..now && AlarmStore.ring(context)?.ringAt != it.nextAt }
    before.filter { old -> due.none { it.id == old.id } }.forEach { cancel(context, it.id) }
    AlarmStore.saveAlarms(context, incoming)
    due.forEach { AlarmReceiver.startRinging(context, it, it.nextAt) }
    incoming.forEach { set(context, it.nextAt, ringIntent(context, it.id)) }
  }

  fun schedule(context: Context, alarm: StoredAlarm) = set(context, alarm.nextAt, ringIntent(context, alarm.id))

  fun scheduleSnooze(context: Context, until: Long) = set(context, until, snoozeIntent(context))

  fun cancelSnooze(context: Context) = manager(context).cancel(snoozeIntent(context))

  fun cancel(context: Context, id: String) = manager(context).cancel(ringIntent(context, id))

  /** After a restart, an app update or a clock change: work out every time again. */
  fun rescheduleAll(context: Context, restarted: Boolean) {
    val now = System.currentTimeMillis()
    val late = mutableListOf<Pair<StoredAlarm, Long>>()
    val alarms = AlarmStore.alarms(context).mapNotNull { alarm ->
      // The phone was restarting when the alarm was due: ring now instead of missing the morning.
      if (restarted && alarm.nextAt in (now - LATE_LIMIT_MS)..now) late.add(alarm to alarm.nextAt)
      if (alarm.nextAt <= now && alarm.repeatDays.isEmpty()) null
      else alarm.nextOccurrence(now)?.let { alarm.withNextAt(it) }
    }
    AlarmStore.saveAlarms(context, alarms)
    alarms.forEach { schedule(context, it) }

    val ring = AlarmStore.ring(context)
    when {
      ring != null && ring.snoozed && ring.snoozeUntil > now -> scheduleSnooze(context, ring.snoozeUntil)
      ring != null && restarted -> AlarmReceiver.resume(context, ring)
      else -> late.firstOrNull()?.let { (alarm, at) -> AlarmReceiver.startRinging(context, alarm, at) }
    }
  }

  private fun set(context: Context, at: Long, intent: PendingIntent) {
    val alarms = manager(context)
    try {
      if (canBeExact(context)) {
        val show = PendingIntent.getActivity(
          context,
          0,
          context.packageManager.getLaunchIntentForPackage(context.packageName) ?: Intent(),
          PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        alarms.setAlarmClock(AlarmManager.AlarmClockInfo(at, show), intent)
        return
      }
    } catch (_: SecurityException) {
      // The permission was taken away between the check and the call.
    }
    alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent)
  }

  private fun ringIntent(context: Context, id: String): PendingIntent =
    PendingIntent.getBroadcast(
      context,
      id.hashCode(),
      Intent(context, AlarmReceiver::class.java).setAction(ACTION_RING).putExtra(EXTRA_ID, id),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

  private fun snoozeIntent(context: Context): PendingIntent =
    PendingIntent.getBroadcast(
      context,
      SNOOZE_REQUEST,
      Intent(context, AlarmReceiver::class.java).setAction(ACTION_SNOOZE_OVER),
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
}
