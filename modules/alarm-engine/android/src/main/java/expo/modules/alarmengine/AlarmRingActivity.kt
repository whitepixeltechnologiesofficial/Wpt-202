package expo.modules.alarmengine

import android.app.Activity
import android.app.KeyguardManager
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextClock
import android.widget.TextView

/** S-30, shown over the lock screen. Leaving it never stops the alarm (FR-AL-11). */
class AlarmRingActivity : Activity() {

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    setShowWhenLocked(true)
    setTurnScreenOn(true)
    window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    window.statusBarColor = NIGHT
    window.navigationBarColor = NIGHT
  }

  override fun onResume() {
    super.onResume()
    val ring = AlarmStore.ring(this)
    if (ring == null || ring.snoozed) finish() else show(ring)
  }

  @Deprecated("The alarm keeps ringing; the back button does nothing here.")
  @Suppress("MissingSuperCall")
  override fun onBackPressed() = Unit

  private fun show(ring: Ring) {
    val page = LinearLayout(this).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER_HORIZONTAL
      setBackgroundColor(NIGHT)
      setPadding(dp(24), dp(72), dp(24), dp(40))
    }
    page.addView(TextClock(this).apply {
      format12Hour = "h:mm a"
      format24Hour = "HH:mm"
      setTextColor(TEXT)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 60f)
      typeface = Typeface.DEFAULT_BOLD
      gravity = Gravity.CENTER
    })
    page.addView(words(ring.alarm.label.ifEmpty { AlarmStore.text(this, "title") }, 24f, TEXT))
    page.addView(words(ring.alarm.missionText, 16f, SOFT))
    page.addView(View(this), LinearLayout.LayoutParams(1, 0, 1f))
    page.addView(action(AlarmStore.text(this, "startMission"), filled = true) { openMission() }, wide(64))
    val left = AlarmActions.snoozesLeft(this, ring)
    if (left > 0) {
      page.addView(
        action(AlarmStore.text(this, "snooze").replace("%d", left.toString()), filled = false) {
          AlarmActions.snooze(this)
          finish()
        },
        wide(56),
      )
    }
    setContentView(page)
  }

  private fun openMission() {
    val launch = packageManager.getLaunchIntentForPackage(packageName) ?: return
    launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    val unlocked = getSystemService(android.os.UserManager::class.java).isUserUnlocked
    if (unlocked) {
      startActivity(launch) // AlarmEnginePackage lets the app show over the lock screen while it rings
      return
    }
    // I-7: right after a restart the app itself needs one unlock first. The alarm keeps ringing.
    getSystemService(KeyguardManager::class.java).requestDismissKeyguard(
      this,
      object : KeyguardManager.KeyguardDismissCallback() {
        override fun onDismissSucceeded() = startActivity(launch)
      },
    )
  }

  private fun words(value: String, size: Float, color: Int) = TextView(this).apply {
    text = value
    setTextColor(color)
    setTextSize(TypedValue.COMPLEX_UNIT_SP, size)
    gravity = Gravity.CENTER
    setPadding(0, dp(8), 0, 0)
  }

  private fun action(value: String, filled: Boolean, onTap: () -> Unit) = Button(this).apply {
    text = value
    isAllCaps = false
    setTextSize(TypedValue.COMPLEX_UNIT_SP, 18f)
    setTextColor(if (filled) NIGHT else GOLD)
    background = GradientDrawable().apply {
      cornerRadius = dp(14).toFloat()
      if (filled) setColor(GOLD) else setStroke(dp(2), GOLD)
    }
    setOnClickListener { onTap() }
  }

  private fun wide(height: Int) =
    LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(height)).apply { topMargin = dp(12) }

  private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

  private companion object {
    val NIGHT = Color.parseColor("#0B1020")
    val TEXT = Color.parseColor("#E8ECF5")
    val SOFT = Color.parseColor("#A8B0C4")
    val GOLD = Color.parseColor("#F5D76E")
  }
}
