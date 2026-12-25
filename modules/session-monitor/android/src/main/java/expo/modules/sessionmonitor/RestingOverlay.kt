package expo.modules.sessionmonitor

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.drawable.GradientDrawable
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView

/** S-14: a calm screen over a blocked app. It takes every touch, so the app below cannot be used. */
@SuppressLint("ViewConstructor")
class RestingOverlay(
  context: Context,
  message: String,
  goBack: String,
  usePass: String?,
  night: Boolean,
  private val onGoBack: () -> Unit,
  onUsePass: () -> Unit,
) : FrameLayout(context) {
  private val background = Color.parseColor(if (night) "#0B1020" else "#F7F5EF")
  private val textColor = Color.parseColor(if (night) "#E8ECF5" else "#1E2430")
  private val accent = Color.parseColor(if (night) "#F5D76E" else "#3A7D44")

  init {
    setBackgroundColor(background)
    isClickable = true
    isFocusable = true
    isFocusableInTouchMode = true

    val column = LinearLayout(context).apply {
      orientation = LinearLayout.VERTICAL
      gravity = Gravity.CENTER
      setPadding(dp(32), dp(32), dp(32), dp(32))
    }
    column.addView(Picture(context, night), LinearLayout.LayoutParams(dp(140), dp(140)))
    column.addView(TextView(context).apply {
      text = message
      setTextColor(textColor)
      setTextSize(TypedValue.COMPLEX_UNIT_SP, 22f)
      gravity = Gravity.CENTER
      setPadding(0, dp(24), 0, dp(24))
    })
    column.addView(button(goBack, filled = true, onGoBack), wide())
    if (usePass != null) column.addView(button(usePass, filled = false, onUsePass), wide())
    addView(column, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
  }

  private fun button(label: String, filled: Boolean, onTap: () -> Unit) = Button(context).apply {
    text = label
    isAllCaps = false
    minimumHeight = dp(52)
    setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
    setTextColor(if (filled) this@RestingOverlay.background else accent)
    setBackground(GradientDrawable().apply {
      cornerRadius = dp(14).toFloat()
      if (filled) setColor(accent) else setStroke(dp(2), accent)
    })
    setOnClickListener { onTap() }
  }

  private fun wide() = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT)
    .apply { topMargin = dp(12) }

  private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

  /** The Back key does the same as "Go back". */
  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    if (event.keyCode != KeyEvent.KEYCODE_BACK) return super.dispatchKeyEvent(event)
    if (event.action == KeyEvent.ACTION_UP) onGoBack()
    return true
  }

  /** A star at night, a flower by day. */
  private class Picture(context: Context, private val night: Boolean) : View(context) {
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val path = Path()

    override fun onDraw(canvas: Canvas) {
      val c = width / 2f
      if (night) {
        paint.color = Color.parseColor("#F5D76E")
        val inner = c * 0.12f
        path.reset()
        path.moveTo(c, 0f)
        path.quadTo(c + inner, c - inner, c * 2, c)
        path.quadTo(c + inner, c + inner, c, c * 2)
        path.quadTo(c - inner, c + inner, 0f, c)
        path.quadTo(c - inner, c - inner, c, 0f)
        path.close()
        canvas.drawPath(path, paint)
        return
      }
      paint.color = Color.parseColor("#E8607A")
      for (petal in 0 until 8) {
        canvas.save()
        canvas.rotate(petal * 45f, c, c)
        canvas.drawOval(c * 0.78f, c * 0.06f, c * 1.22f, c * 0.86f, paint)
        canvas.restore()
      }
      paint.color = Color.parseColor("#F5D76E")
      canvas.drawCircle(c, c, c * 0.26f, paint)
    }
  }
}
