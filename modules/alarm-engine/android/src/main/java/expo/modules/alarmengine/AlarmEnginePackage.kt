package expo.modules.alarmengine

import android.app.Activity
import android.content.Context
import android.os.Bundle
import expo.modules.core.interfaces.Package
import expo.modules.core.interfaces.ReactActivityLifecycleListener

/**
 * Lets the mission and the morning report show over the lock screen, but only for a ringing alarm.
 * Once the alarm is over and the app leaves the screen, the lock screen covers it again.
 */
class AlarmEnginePackage : Package {
  override fun createReactActivityLifecycleListeners(activityContext: Context): List<ReactActivityLifecycleListener> =
    listOf(object : ReactActivityLifecycleListener {
      override fun onCreate(activity: Activity, savedInstanceState: Bundle?) = allowWhileRinging(activity)

      override fun onResume(activity: Activity) = allowWhileRinging(activity)

      override fun onPause(activity: Activity) {
        if (!isRinging(activity)) {
          activity.setShowWhenLocked(false)
          activity.setTurnScreenOn(false)
        }
      }
    })

  private fun isRinging(context: Context): Boolean = AlarmStore.ring(context)?.snoozed == false

  private fun allowWhileRinging(activity: Activity) {
    if (!isRinging(activity)) return
    activity.setShowWhenLocked(true)
    activity.setTurnScreenOn(true)
  }
}
