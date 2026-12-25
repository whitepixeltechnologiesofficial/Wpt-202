package expo.modules.sessionmonitor

import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.graphics.PixelFormat
import android.media.AudioManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.util.Log
import android.view.WindowManager

/**
 * Runs only during a focus session, a night or a nap. It writes down what happens, shows the resting
 * screen (S-14), and sends N-01, N-02 and N-06. What the facts MEAN is decided by the app's rules.
 *
 * Threads: checks run on their own thread, the resting screen is drawn on the main thread.
 */
class SessionMonitorService : Service() {
  private val main = Handler(Looper.getMainLooper())
  private lateinit var thread: HandlerThread
  private lateinit var work: Handler

  // Everything below is used on the work thread only.
  private var ready = false
  private var screenOn = true
  private var unlocked = true
  private var front = "own"
  private var frontPackage = ""
  private var lastUsageAt = 0L
  private var onCall = false
  private var awaySince = 0L
  private var blockingOff = false
  private var never = NeverBlockSet(emptySet(), emptySet())
  private var blocked: Set<String> = emptySet()
  private var allowed: Set<String> = emptySet()
  private var overlayWanted = false

  // Main thread only.
  private var overlay: RestingOverlay? = null

  private val receiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      val action = intent.action
      if (action == Intent.ACTION_SHUTDOWN || action == QUICK_POWER_OFF) {
        SessionStore.add(this@SessionMonitorService, "shutdown") // at once: the phone is going off
        return
      }
      work.post { onPhoneEvent(action) }
    }
  }

  private val check = object : Runnable {
    override fun run() {
      try {
        look()
      } catch (error: Exception) {
        Log.w("SessionMonitor", "Check failed", error)
      }
      // FR-BL-10: nothing to look at while the screen is off or locked.
      if (screenOn && unlocked) work.postDelayed(this, CHECK_MS)
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    alive = true
    thread = HandlerThread("session-monitor").apply { start() }
    work = Handler(thread.looper)
    val filter = IntentFilter().apply {
      addAction(Intent.ACTION_SCREEN_ON)
      addAction(Intent.ACTION_SCREEN_OFF)
      addAction(Intent.ACTION_USER_PRESENT)
      addAction(Intent.ACTION_SHUTDOWN)
      addAction(QUICK_POWER_OFF)
      addAction(ALARM_RINGING)
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
    } else {
      @Suppress("UnspecifiedRegisterReceiverFlag")
      registerReceiver(receiver, filter)
    }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val plan = SessionStore.plan(this)
    showStatus(plan)
    if (plan == null || plan.over) {
      stopForeground(STOP_FOREGROUND_REMOVE)
      stopSelf()
      return START_NOT_STICKY
    }
    if (intent?.action == ACTION_END) {
      work.post { reachedPlannedEnd() }
      return START_STICKY
    }
    val fromApp = intent?.action == ACTION_BEGIN
    work.post { if (!ready || fromApp) begin(plan, fromApp) }
    return START_STICKY
  }

  override fun onDestroy() {
    alive = false
    unregisterReceiver(receiver)
    work.removeCallbacksAndMessages(null)
    thread.quitSafely()
    removeOverlay()
    super.onDestroy()
  }

  // ------------------------------------------------------------------ start

  private fun begin(plan: SessionPlan, fromApp: Boolean) {
    ready = true
    onCall = false
    awaySince = 0L
    blockingOff = false
    frontPackage = ""
    never = NeverBlockResolver.resolve(this)
    blocked = SessionStore.list(this, "blocked")
    allowed = SessionStore.list(this, "allowed")
    screenOn = getSystemService(PowerManager::class.java).isInteractive
    unlocked = !getSystemService(KeyguardManager::class.java).isKeyguardLocked
    lastUsageAt = System.currentTimeMillis()
    front = if (fromApp || AppVisibility.inFront) "own" else "home"
    if (!fromApp) {
      // Back after a stop: write down how the phone is now, so the record is right from here on.
      SessionStore.add(this, if (screenOn && unlocked) "unlock" else "screen_off")
      if (screenOn && unlocked) SessionStore.add(this, "front", front)
    }
    SessionTimers.heartbeat(this, plan)
    SessionTimers.sessionEnd(this, plan)
    startLooking()
  }

  private fun startLooking() {
    work.removeCallbacks(check)
    if (screenOn && unlocked) work.post(check)
  }

  // ------------------------------------------------------------------ phone events

  private fun onPhoneEvent(action: String?) {
    when (action) {
      Intent.ACTION_SCREEN_OFF -> {
        screenOn = false
        unlocked = false
        awaySince = 0L
        setOverlay(false)
        SessionStore.add(this, "screen_off")
      }
      Intent.ACTION_SCREEN_ON -> {
        screenOn = true
        SessionStore.add(this, "screen_on")
        // Phones without a lock never send "user present".
        if (!getSystemService(KeyguardManager::class.java).isKeyguardLocked) onUnlock()
      }
      Intent.ACTION_USER_PRESENT -> onUnlock()
      ALARM_RINGING -> onAlarm()
    }
  }

  private fun onUnlock() {
    if (unlocked) return
    unlocked = true
    SessionStore.add(this, "unlock")
    val plan = SessionStore.plan(this) ?: return
    if (nightIsOverByUse(plan)) finish(null) else startLooking()
  }

  /** I-10: with no ending alarm, the first use after the wake point ends the night. */
  private fun nightIsOverByUse(plan: SessionPlan): Boolean {
    val wakePoint = plan.wakePoint ?: return false
    return plan.kind == "night" && !plan.hasEndingAlarm && System.currentTimeMillis() >= wakePoint
  }

  /** FR-BL-09: blocking stops the moment the ending alarm rings. */
  private fun onAlarm() {
    val plan = SessionStore.plan(this) ?: return
    if (plan.isFocus) return
    val earliest = if (plan.kind == "nap") plan.startAt else plan.startAt + ENDING_ALARM_MIN_MS
    if (System.currentTimeMillis() < earliest) return
    blockingOff = true
    setOverlay(false)
  }

  // ------------------------------------------------------------------ the check, twice a second

  private fun look() {
    val plan = SessionStore.plan(this) ?: return
    if (plan.over) return
    val now = SessionStore.now(this, plan)
    if (nightIsOverByUse(plan)) return finish(null)

    val callNow = isCallActive(this)
    if (callNow != onCall) {
      onCall = callNow
      SessionStore.add(this, if (callNow) "call_on" else "call_off")
    }

    val next = frontClass()
    if (next != front) {
      front = next
      SessionStore.add(this, "front", next)
    }

    val pass = plan.passActiveAt(now)
    val rest = front == "blocked" && !pass && !onCall && !blockingOff && Permissions.canDrawOverlays(this)
    setOverlay(rest)

    if (!plan.isFocus) return
    val fine = front == "own" || front == "allowed" || pass || onCall || rest
    if (fine) {
      awaySince = 0L
      return
    }
    if (awaySince == 0L) {
      awaySince = now
      if (!plan.leaveNotified) {
        SessionStore.change(this) { it.put("leaveNotified", true) }
        notify(NOTE_LEAVE, SessionStore.text(this, "leave"), sound = true)
      }
    } else if (now - awaySince >= plan.graceMs) {
      finish(null) // interrupted; the app's rules find the same moment in the record
    }
  }

  private fun frontClass(): String {
    if (!Permissions.hasUsageAccess(this)) return if (AppVisibility.inFront) "own" else "other" // FR-BL-07
    val usage = getSystemService(UsageStatsManager::class.java)
    val now = System.currentTimeMillis()
    val events = usage.queryEvents(minOf(lastUsageAt, now) - LOOK_BACK_MS, now)
    if (events != null) {
      val event = UsageEvents.Event()
      while (events.hasNextEvent()) {
        events.getNextEvent(event)
        if (event.eventType == UsageEvents.Event.ACTIVITY_RESUMED && event.timeStamp >= lastUsageAt) {
          lastUsageAt = event.timeStamp
          frontPackage = event.packageName ?: frontPackage
        }
      }
    }
    if (AppVisibility.inFront || frontPackage.isEmpty()) return if (AppVisibility.inFront) "own" else front
    return classify(frontPackage)
  }

  private fun classify(name: String): String = when {
    name == packageName -> "own"
    name in never.home -> "home"
    name in never.others -> "never"
    name in allowed -> "allowed"
    name in blocked -> "blocked"
    else -> "other"
  }

  // ------------------------------------------------------------------ the end

  private fun reachedPlannedEnd() {
    val plan = SessionStore.plan(this) ?: return
    if (plan.over) return
    SessionStore.add(this, "session_end")
    val bloomed = plan.isFocus && !AppVisibility.inFront
    finish(if (bloomed) SessionStore.text(this, "bloom") else null, plan.sessionSound)
  }

  private fun finish(message: String?, sound: Boolean = true) {
    SessionStore.change(this) { it.put("over", true) }
    SessionTimers.cancel(this)
    setOverlay(false)
    getSystemService(NotificationManager::class.java).cancel(NOTE_LEAVE)
    if (message != null) notify(NOTE_BLOOM, message, sound)
    main.post {
      if (SessionStore.plan(this)?.over == false) return@post // a new session started meanwhile
      stopForeground(STOP_FOREGROUND_REMOVE)
      stopSelf()
    }
  }

  // ------------------------------------------------------------------ the resting screen (S-14)

  private fun setOverlay(wanted: Boolean) {
    if (wanted == overlayWanted) return
    overlayWanted = wanted
    SessionStore.add(this, if (wanted) "overlay_on" else "overlay_off")
    main.post { if (wanted) showOverlay() else removeOverlay() }
  }

  private fun showOverlay() {
    if (overlay != null) return
    val plan = SessionStore.plan(this) ?: return
    val view = RestingOverlay(
      context = this,
      message = SessionStore.text(this, if (plan.isFocus) "restingFocus" else "restingNight"),
      goBack = SessionStore.text(this, "goBack"),
      usePass = if (plan.passStartedAt == null) SessionStore.text(this, "usePass") else null,
      night = !plan.isFocus,
      onGoBack = { openApp() },
      onUsePass = {
        startPass(this)
        work.post { look() }
      },
    )
    val params = WindowManager.LayoutParams(
      WindowManager.LayoutParams.MATCH_PARENT,
      WindowManager.LayoutParams.MATCH_PARENT,
      WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
      WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
      PixelFormat.OPAQUE,
    )
    params.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
    try {
      getSystemService(WindowManager::class.java).addView(view, params)
      overlay = view
      view.requestFocus()
    } catch (error: RuntimeException) {
      Log.w("SessionMonitor", "The resting screen was refused", error)
      work.post {
        overlayWanted = false
        blockingOff = true // FR-BL-08: the session goes on without blocking
        SessionStore.add(this, "overlay_off")
      }
    }
  }

  private fun removeOverlay() {
    val view = overlay ?: return
    overlay = null
    try {
      getSystemService(WindowManager::class.java).removeViewImmediate(view)
    } catch (_: IllegalArgumentException) {
      // already gone
    }
  }

  /** The app opens while the resting screen is still visible; from Android 15 this is required. */
  private fun openApp() {
    val launch = packageManager.getLaunchIntentForPackage(packageName) ?: return
    startActivity(launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT))
  }

  // ------------------------------------------------------------------ notifications

  private fun openAppIntent(): PendingIntent = PendingIntent.getActivity(
    this,
    0,
    packageManager.getLaunchIntentForPackage(packageName) ?: Intent(),
    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
  )

  /** N-06: silent, low, and gone the moment the session ends. */
  private fun showStatus(plan: SessionPlan?) {
    val manager = getSystemService(NotificationManager::class.java)
    val channel = NotificationChannel(CHANNEL_STATUS, SessionStore.text(this, "channelStatus").ifEmpty { "Status" }, NotificationManager.IMPORTANCE_LOW)
    channel.setSound(null, null)
    channel.enableVibration(false)
    channel.setShowBadge(false)
    manager.createNotificationChannel(channel)
    val status = Notification.Builder(this, CHANNEL_STATUS)
      .setSmallIcon(R.drawable.session_monitor_notification)
      .setContentTitle(SessionStore.text(this, plan?.kind ?: "focus"))
      .setCategory(Notification.CATEGORY_SERVICE)
      .setOngoing(true)
      .setShowWhen(false)
      .setContentIntent(openAppIntent())
      .build()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
      startForeground(NOTE_STATUS, status, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
    } else {
      startForeground(NOTE_STATUS, status)
    }
  }

  private fun notify(id: Int, message: String, sound: Boolean) {
    val manager = getSystemService(NotificationManager::class.java)
    val name = SessionStore.text(this, "channelSessions").ifEmpty { "Sessions" }
    val channelId = if (sound) CHANNEL_SESSIONS else CHANNEL_SESSIONS_QUIET
    val channel = NotificationChannel(channelId, name, NotificationManager.IMPORTANCE_DEFAULT)
    if (!sound) channel.setSound(null, null)
    manager.createNotificationChannel(channel)
    manager.notify(
      id,
      Notification.Builder(this, channelId)
        .setSmallIcon(R.drawable.session_monitor_notification)
        .setContentTitle(message)
        .setAutoCancel(true)
        .setContentIntent(openAppIntent())
        .build(),
    )
  }

  companion object {
    private const val CHECK_MS = 500L
    private const val LOOK_BACK_MS = 2_000L
    private const val ENDING_ALARM_MIN_MS = 3 * 60 * 60_000L
    private const val QUICK_POWER_OFF = "android.intent.action.QUICKBOOT_POWEROFF"
    private const val ALARM_RINGING = "in.whitepixeltechnologies.wpt202a.ALARM_RINGING"
    private const val ACTION_BEGIN = "expo.modules.sessionmonitor.BEGIN"
    private const val ACTION_END = "expo.modules.sessionmonitor.END"
    private const val CHANNEL_STATUS = "status"
    private const val CHANNEL_SESSIONS = "sessions"
    private const val CHANNEL_SESSIONS_QUIET = "sessions_quiet"
    private const val NOTE_STATUS = 4201
    private const val NOTE_LEAVE = 4202
    private const val NOTE_BLOOM = 4203

    /** True from the moment a start is asked for, so a slow start is never mistaken for a stop. */
    @Volatile
    var alive = false
      private set

    fun begin(context: Context) = launch(context, ACTION_BEGIN)

    fun start(context: Context) = launch(context, null)

    fun endPlanned(context: Context) = launch(context, ACTION_END)

    fun stop(context: Context) {
      SessionTimers.cancel(context)
      context.stopService(Intent(context, SessionMonitorService::class.java))
      alive = false
    }

    private fun launch(context: Context, action: String?) {
      alive = true
      try {
        context.startForegroundService(Intent(context, SessionMonitorService::class.java).setAction(action))
      } catch (error: Exception) {
        alive = false
        Log.e("SessionMonitor", "Monitoring could not start", error)
      }
    }

    /** One pass per session, from the app or from the resting screen. */
    fun startPass(context: Context) {
      val plan = SessionStore.plan(context) ?: return
      if (plan.over || plan.passStartedAt != null) return
      SessionStore.add(context, "pass_start")
      SessionStore.change(context) { it.put("passStartedAt", SessionStore.now(context, plan)) }
      SessionStore.plan(context)?.let { if (it.isFocus) SessionTimers.sessionEnd(context, it) }
    }

    fun endPass(context: Context) {
      val plan = SessionStore.plan(context) ?: return
      val now = SessionStore.now(context, plan)
      if (!plan.passActiveAt(now)) return
      SessionStore.add(context, "pass_end")
      SessionStore.change(context) { it.put("passEndedAt", now) }
      SessionStore.plan(context)?.let { if (it.isFocus) SessionTimers.sessionEnd(context, it) }
    }

    /** Calls are read from the sound mode, which needs no permission (architecture 8.5). */
    fun isCallActive(context: Context): Boolean =
      when (context.getSystemService(AudioManager::class.java).mode) {
        AudioManager.MODE_IN_CALL, AudioManager.MODE_IN_COMMUNICATION, AudioManager.MODE_RINGTONE -> true
        else -> false
      }
  }
}

/** Whether our own screens are in front. Set by the module; works without any permission. */
internal object AppVisibility {
  @Volatile
  var inFront = false
}
