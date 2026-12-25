package expo.modules.sessionmonitor

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log

/** Two timers that work while the phone is idle: "still alive" and "the session is over" (FC-9). */
internal object SessionTimers {
  const val HEARTBEAT = "expo.modules.sessionmonitor.HEARTBEAT"
  const val SESSION_END = "expo.modules.sessionmonitor.SESSION_END"

  fun heartbeat(context: Context, plan: SessionPlan) =
    set(context, HEARTBEAT, 1, System.currentTimeMillis() + plan.heartbeatMs)

  fun sessionEnd(context: Context, plan: SessionPlan) {
    val left = plan.plannedEnd() - SessionStore.now(context, plan)
    set(context, SESSION_END, 2, System.currentTimeMillis() + maxOf(0L, left))
  }

  fun cancel(context: Context) {
    val alarms = context.getSystemService(AlarmManager::class.java)
    alarms.cancel(intent(context, HEARTBEAT, 1))
    alarms.cancel(intent(context, SESSION_END, 2))
  }

  private fun set(context: Context, action: String, code: Int, at: Long) {
    val alarms = context.getSystemService(AlarmManager::class.java)
    val intent = intent(context, action, code)
    val exact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms()
    try {
      if (exact) {
        alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent)
        return
      }
    } catch (_: SecurityException) {
      // The permission was taken away between the check and the call.
    }
    alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent)
  }

  private fun intent(context: Context, action: String, code: Int) = PendingIntent.getBroadcast(
    context,
    code,
    Intent(context, SessionTimerReceiver::class.java).setAction(action),
    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
  )
}

class SessionTimerReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val plan = SessionStore.plan(context) ?: return
    if (plan.over) return
    when (intent.action) {
      SessionTimers.HEARTBEAT -> {
        SessionStore.add(context, if (SessionMonitorService.alive) "heartbeat" else "service_missing")
        SessionTimers.heartbeat(context, plan)
        if (!SessionMonitorService.alive) SessionMonitorService.start(context)
      }
      SessionTimers.SESSION_END -> {
        if (SessionStore.now(context, plan) < plan.plannedEnd()) SessionTimers.sessionEnd(context, plan)
        else SessionMonitorService.endPlanned(context)
      }
    }
  }
}

/** A restart during a session: written down, and monitoring goes on (FR-FO-15, FR-NI-17). */
class SessionBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_BOOT_COMPLETED && intent.action != Intent.ACTION_LOCKED_BOOT_COMPLETED) return
    val plan = SessionStore.plan(context) ?: return
    if (plan.over) return
    if (SessionStore.isNewBoot(context)) SessionStore.add(context, "boot")
    if (SessionStore.now(context, plan) >= plan.plannedEnd()) {
      SessionStore.change(context) { it.put("over", true) }
      return
    }
    if (!SessionMonitorService.alive) SessionMonitorService.start(context)
    Log.i("SessionMonitor", "Monitoring continues after a restart")
  }
}
