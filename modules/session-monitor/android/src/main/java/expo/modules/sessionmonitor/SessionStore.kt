package expo.modules.sessionmonitor

import android.content.Context
import android.os.SystemClock
import android.provider.Settings
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream

/** The running session, exactly as the app started it. Fixed until the session ends (FR-SE-02). */
internal class SessionPlan(val json: JSONObject) {
  val id: String get() = json.getString("id")
  val kind: String get() = json.getString("kind")
  val isFocus: Boolean get() = kind == "focus"
  val startAt: Long get() = json.getDouble("startAt").toLong()
  val endAt: Long get() = json.getDouble("endAt").toLong()
  val passMs: Long get() = json.getDouble("passMs").toLong()
  val graceMs: Long get() = json.getDouble("graceMs").toLong()
  val heartbeatMs: Long get() = json.getDouble("heartbeatMs").toLong()
  val wakePoint: Long? get() = if (json.isNull("wakePoint")) null else json.getDouble("wakePoint").toLong()
  val hasEndingAlarm: Boolean get() = json.optBoolean("hasEndingAlarm", false)
  val sessionSound: Boolean get() = json.optBoolean("sessionSound", true)
  val startElapsed: Long get() = json.optLong("startElapsed", 0L)
  val boot: Int get() = json.optInt("boot", -1)
  /** The service has finished its work; the app still has to read the events. */
  val over: Boolean get() = json.optBoolean("over", false)
  val passStartedAt: Long? get() = if (json.has("passStartedAt")) json.getLong("passStartedAt") else null
  val passEndedAt: Long? get() = if (json.has("passEndedAt")) json.getLong("passEndedAt") else null
  val leaveNotified: Boolean get() = json.optBoolean("leaveNotified", false)

  fun passActiveAt(now: Long): Boolean {
    val from = passStartedAt ?: return false
    return now < (passEndedAt ?: (from + passMs))
  }

  /** Focus only: the pass pauses the timer, so the end moves by the time the pass really took. */
  fun plannedEnd(): Long {
    val from = passStartedAt ?: return endAt
    return endAt + ((passEndedAt ?: (from + passMs)) - from)
  }
}

/**
 * The session plan and the recorded facts. They are kept in device-protected storage, so monitoring
 * can go on after a restart before the first unlock. App names never go in here: only a class such
 * as "blocked" or "home" is written down.
 */
internal object SessionStore {
  private const val PREFERENCES = "wpt202a_session"
  private const val LISTS = "wpt202a_lists"
  private const val EVENTS = "session-events.jsonl"
  private val lock = Any()

  private fun prefs(context: Context) =
    context.createDeviceProtectedStorageContext().getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)

  private fun eventsFile(context: Context) = File(context.createDeviceProtectedStorageContext().noBackupFilesDir, EVENTS)

  fun bootCount(context: Context): Int = Settings.Global.getInt(context.contentResolver, Settings.Global.BOOT_COUNT, 0)

  // ---- texts ----

  fun saveTexts(context: Context, texts: Map<String, String>) {
    prefs(context).edit().putString("texts", JSONObject(texts).toString()).apply()
  }

  fun text(context: Context, key: String): String =
    JSONObject(prefs(context).getString("texts", "{}") ?: "{}").optString(key)

  // ---- plan ----

  fun plan(context: Context): SessionPlan? =
    prefs(context).getString("plan", null)?.let { SessionPlan(JSONObject(it)) }

  fun start(context: Context, raw: String) = synchronized(lock) {
    val json = JSONObject(raw)
    // App names are needed only after unlock, so they stay in the normal private storage.
    context.getSharedPreferences(LISTS, Context.MODE_PRIVATE).edit()
      .putStringSet("blocked", strings(json.optJSONArray("blocked")))
      .putStringSet("allowed", strings(json.optJSONArray("allowed")))
      .commit()
    json.remove("blocked")
    json.remove("allowed")
    json.put("startElapsed", SystemClock.elapsedRealtime()).put("boot", bootCount(context))
    eventsFile(context).delete()
    prefs(context).edit().putString("plan", json.toString()).putInt("lastBoot", bootCount(context)).commit()
  }

  fun change(context: Context, edit: (JSONObject) -> Unit) {
    synchronized(lock) {
      val json = plan(context)?.json ?: return
      edit(json)
      prefs(context).edit().putString("plan", json.toString()).commit()
    }
  }

  fun list(context: Context, name: String): Set<String> = try {
    context.getSharedPreferences(LISTS, Context.MODE_PRIVATE).getStringSet(name, emptySet())?.toSet() ?: emptySet()
  } catch (_: IllegalStateException) {
    emptySet() // before the first unlock after a restart
  }

  // ---- the session clock ----

  /** Focus runs on the phone's steady clock, so changing the time cannot move it (PRD 9.3). */
  fun now(context: Context, plan: SessionPlan): Long =
    if (plan.isFocus && plan.boot == bootCount(context)) plan.startAt + (SystemClock.elapsedRealtime() - plan.startElapsed)
    else System.currentTimeMillis()

  // ---- events ----

  fun add(context: Context, type: String, appClass: String? = null) = synchronized(lock) {
    val plan = plan(context) ?: return@synchronized
    val event = JSONObject().put("id", plan.id).put("at", now(context, plan)).put("type", type)
    if (appClass != null) event.put("cls", appClass)
    FileOutputStream(eventsFile(context), true).use { out ->
      out.write((event.toString() + "\n").toByteArray())
      out.fd.sync()
    }
  }

  fun events(context: Context, id: String): String = synchronized(lock) {
    val list = JSONArray()
    val file = eventsFile(context)
    if (file.exists()) {
      file.forEachLine { line ->
        // A line cut short by a sudden power loss is skipped, never fatal.
        val event = try { JSONObject(line) } catch (_: org.json.JSONException) { null }
        if (event?.optString("id") == id) {
          event.remove("id")
          list.put(event)
        }
      }
    }
    list.toString()
  }

  /** True once per restart. */
  fun isNewBoot(context: Context): Boolean {
    val boot = bootCount(context)
    if (prefs(context).getInt("lastBoot", -1) == boot) return false
    prefs(context).edit().putInt("lastBoot", boot).commit()
    return true
  }

  fun finish(context: Context) {
    prefs(context).edit().remove("plan").commit()
  }

  fun clear(context: Context) = synchronized(lock) {
    prefs(context).edit().remove("plan").commit()
    eventsFile(context).delete()
    context.getSharedPreferences(LISTS, Context.MODE_PRIVATE).edit().clear().commit()
    Unit
  }

  private fun strings(array: JSONArray?): Set<String> =
    if (array == null) emptySet() else (0 until array.length()).map { array.getString(it) }.toSet()
}
