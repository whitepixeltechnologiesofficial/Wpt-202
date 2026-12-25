package expo.modules.alarmengine

import android.content.Context

/** What the ring screen and the app can do with a ringing alarm. */
internal object AlarmActions {
  fun canSnooze(context: Context, ring: Ring): Boolean = snoozesLeft(context, ring) > 0

  fun snoozesLeft(context: Context, ring: Ring): Int =
    if (ring.alarm.snoozeOn && !ring.snoozed) AlarmStore.value(context, "snoozeCount", 2) - ring.snoozes else 0

  fun snooze(context: Context, until: Long? = null) {
    val ring = AlarmStore.ring(context) ?: return
    if (!canSnooze(context, ring)) return
    val end = until ?: (System.currentTimeMillis() + AlarmStore.value(context, "snoozeMinutes", 5) * 60_000L)
    AlarmStore.saveRing(context, ring.copy(snoozed = true, snoozes = ring.snoozes + 1, snoozeUntil = end))
    AlarmStore.addFact(context, ring.alarm.id, "snooze", ring.ringAt)
    AlarmScheduler.scheduleSnooze(context, end)
    AlarmRingingService.stop(context)
  }

  /** The mission is done: silence, and no snooze comes back. */
  fun stop(context: Context) {
    AlarmStore.saveRing(context, null)
    AlarmScheduler.cancelSnooze(context)
    AlarmRingingService.stop(context)
  }
}
