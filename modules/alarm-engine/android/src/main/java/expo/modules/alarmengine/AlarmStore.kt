package expo.modules.alarmengine

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

/** One alarm, exactly as the app sent it. */
internal class StoredAlarm(val json: JSONObject) {
  val id: String get() = json.getString("id")
  val time: String get() = json.getString("time")
  val nextAt: Long get() = json.getDouble("nextAt").toLong()
  val label: String get() = json.optString("label")
  val sound: String get() = json.optString("sound", "morning-bell")
  val vibration: Boolean get() = json.optBoolean("vibration", true)
  val snoozeOn: Boolean get() = json.optBoolean("snoozeOn", false)
  val missionText: String get() = json.optString("missionText")
  val repeatDays: Set<Int>
    get() {
      val days = json.optJSONArray("repeatDays") ?: return emptySet()
      return (0 until days.length()).map { days.getInt(it) }.toSet()
    }

  /** The next time the clock shows this alarm's time on one of its days (0 = Sunday), after [after]. */
  fun nextOccurrence(after: Long): Long? {
    val skipUntil = if (json.isNull("skipUntil")) 0L else json.optDouble("skipUntil", 0.0).toLong()
    val from = maxOf(after, skipUntil)
    val hour = time.substring(0, 2).toInt()
    val minute = time.substring(3, 5).toInt()
    for (day in 0..8) {
      val at = Calendar.getInstance().apply {
        timeInMillis = from
        add(Calendar.DAY_OF_YEAR, day)
        set(Calendar.HOUR_OF_DAY, hour)
        set(Calendar.MINUTE, minute)
        set(Calendar.SECOND, 0)
        set(Calendar.MILLISECOND, 0)
      }
      if (at.timeInMillis <= from) continue
      if (repeatDays.isEmpty() || (at.get(Calendar.DAY_OF_WEEK) - 1) in repeatDays) return at.timeInMillis
    }
    return null
  }

  fun withNextAt(at: Long): StoredAlarm = StoredAlarm(JSONObject(json.toString()).put("nextAt", at.toDouble()))
}

/** The alarm that is ringing or snoozed right now. */
internal data class Ring(
  val alarm: StoredAlarm,
  val ringAt: Long,
  val snoozed: Boolean,
  val snoozes: Int,
  val snoozeUntil: Long,
)

/**
 * Everything the alarm needs when the app is closed or the phone has just restarted. It is kept in
 * device-protected storage, which can be read before the first unlock.
 */
internal object AlarmStore {
  private const val PREFERENCES = "wpt202a_alarms"
  private const val MAX_FACTS = 200

  private fun prefs(context: Context) =
    context.createDeviceProtectedStorageContext().getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE)

  // ---- texts and rule values from the app ----

  fun configure(context: Context, texts: Map<String, String>, values: Map<String, Double>) {
    prefs(context).edit()
      .putString("texts", JSONObject(texts).toString())
      .putString("values", JSONObject(values).toString())
      .apply()
  }

  fun text(context: Context, key: String): String =
    JSONObject(prefs(context).getString("texts", "{}") ?: "{}").optString(key)

  fun value(context: Context, key: String, fallback: Int): Int =
    JSONObject(prefs(context).getString("values", "{}") ?: "{}").optDouble(key, fallback.toDouble()).toInt()

  // ---- alarms ----

  @Synchronized
  fun alarms(context: Context): List<StoredAlarm> {
    val list = JSONArray(prefs(context).getString("alarms", "[]") ?: "[]")
    return (0 until list.length()).map { StoredAlarm(list.getJSONObject(it)) }
  }

  @Synchronized
  fun saveAlarms(context: Context, alarms: List<StoredAlarm>) {
    val list = JSONArray()
    alarms.forEach { list.put(it.json) }
    prefs(context).edit().putString("alarms", list.toString()).commit()
  }

  // ---- the ring ----

  @Synchronized
  fun ring(context: Context): Ring? {
    val raw = prefs(context).getString("ring", null) ?: return null
    val json = JSONObject(raw)
    return Ring(
      alarm = StoredAlarm(json.getJSONObject("alarm")),
      ringAt = json.getLong("ringAt"),
      snoozed = json.getBoolean("snoozed"),
      snoozes = json.getInt("snoozes"),
      snoozeUntil = json.getLong("snoozeUntil"),
    )
  }

  @Synchronized
  fun saveRing(context: Context, ring: Ring?) {
    val edit = prefs(context).edit()
    if (ring == null) {
      edit.remove("ring").commit()
      return
    }
    val json = JSONObject()
      .put("alarm", ring.alarm.json)
      .put("ringAt", ring.ringAt)
      .put("snoozed", ring.snoozed)
      .put("snoozes", ring.snoozes)
      .put("snoozeUntil", ring.snoozeUntil)
    edit.putString("ring", json.toString()).commit()
  }

  // ---- facts for the app ----

  @Synchronized
  fun addFact(context: Context, alarmId: String, type: String, ringAt: Long) {
    val list = JSONArray(facts(context))
    val seq = prefs(context).getLong("seq", 0L) + 1
    list.put(
      JSONObject()
        .put("seq", seq)
        .put("alarmId", alarmId)
        .put("type", type)
        .put("at", System.currentTimeMillis())
        .put("ringAt", ringAt)
    )
    while (list.length() > MAX_FACTS) list.remove(0)
    prefs(context).edit().putLong("seq", seq).putString("facts", list.toString()).commit()
  }

  @Synchronized
  fun facts(context: Context): String = prefs(context).getString("facts", "[]") ?: "[]"

  @Synchronized
  fun acknowledge(context: Context, seq: Long) {
    val list = JSONArray(facts(context))
    val keep = JSONArray()
    for (i in 0 until list.length()) {
      if (list.getJSONObject(i).getLong("seq") > seq) keep.put(list.getJSONObject(i))
    }
    prefs(context).edit().putString("facts", keep.toString()).commit()
  }

  // ---- the phone's own alarm volume, put back after ringing ----

  fun volumeBefore(context: Context): Int = prefs(context).getInt("volumeBefore", -1)

  fun saveVolumeBefore(context: Context, value: Int) {
    prefs(context).edit().putInt("volumeBefore", value).commit()
  }

  /** Clears alarms, the ring and facts, but keeps the texts so the app works on straight away. */
  @Synchronized
  fun clear(context: Context) {
    prefs(context).edit().remove("alarms").remove("ring").remove("facts").commit()
  }
}
