package expo.modules.alarmengine

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/** The moment an alarm is due, or a snooze is over. */
class AlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    when (intent.action) {
      AlarmScheduler.ACTION_RING -> {
        val id = intent.getStringExtra(AlarmScheduler.EXTRA_ID)
        val alarm = AlarmStore.alarms(context).firstOrNull { it.id == id } ?: return
        // Already rung a moment ago by a sync: this is the same alarm arriving a second time.
        if (alarm.nextAt > System.currentTimeMillis() + EARLY_LIMIT_MS) return
        startRinging(context, alarm, alarm.nextAt)
      }
      AlarmScheduler.ACTION_SNOOZE_OVER -> AlarmStore.ring(context)?.let { resume(context, it) }
    }
  }

  companion object {
    private const val EARLY_LIMIT_MS = 5_000L

    /** SessionMonitor listens for this, so counting and blocking stop at once (architecture 7.9). */
    const val ACTION_ALARM_RINGING = "in.whitepixeltechnologies.wpt202a.ALARM_RINGING"

    internal fun startRinging(context: Context, alarm: StoredAlarm, ringAt: Long) {
      AlarmStore.addFact(context, alarm.id, "ring", ringAt)
      // Plan the next day first, so nothing that happens while ringing can lose it.
      val next = if (alarm.repeatDays.isEmpty()) null else alarm.nextOccurrence(maxOf(ringAt, System.currentTimeMillis()))
      val rest = AlarmStore.alarms(context).filter { it.id != alarm.id }
      val updated = next?.let { alarm.withNextAt(it) }
      AlarmStore.saveAlarms(context, if (updated == null) rest else rest + updated)
      updated?.let { AlarmScheduler.schedule(context, it) }

      // One mission ends every alarm that is ringing, so a second alarm joins the first.
      val current = AlarmStore.ring(context)
      if (current == null || current.snoozed) {
        AlarmScheduler.cancelSnooze(context)
        AlarmStore.saveRing(context, Ring(alarm, ringAt, snoozed = false, snoozes = 0, snoozeUntil = 0L))
      }
      startService(context)
    }

    internal fun resume(context: Context, ring: Ring) {
      AlarmStore.saveRing(context, ring.copy(snoozed = false, snoozeUntil = 0L))
      startService(context)
    }

    private fun startService(context: Context) {
      context.sendBroadcast(Intent(ACTION_ALARM_RINGING).setPackage(context.packageName))
      try {
        context.startForegroundService(Intent(context, AlarmRingingService::class.java))
      } catch (error: Exception) {
        Log.e("AlarmEngine", "Could not start ringing", error)
      }
    }
  }
}

/** Restart, app update, clock change or time-zone change (FR-AL-07). */
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val restarted = intent.action == Intent.ACTION_BOOT_COMPLETED || intent.action == Intent.ACTION_LOCKED_BOOT_COMPLETED
    val known = restarted ||
      intent.action == Intent.ACTION_MY_PACKAGE_REPLACED ||
      intent.action == Intent.ACTION_TIME_CHANGED ||
      intent.action == Intent.ACTION_TIMEZONE_CHANGED
    if (known) AlarmScheduler.rescheduleAll(context, restarted)
  }
}
