package expo.modules.sessionmonitor

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.SystemClock
import android.provider.Settings
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import org.json.JSONObject

/** The JavaScript side is SessionMonitorModule in src/native/platform.ts. */
class SessionMonitorModule : Module() {
  private val context: Context
    get() = requireNotNull(appContext.reactContext) { "The app context is not available yet" }

  override fun definition() = ModuleDefinition {
    Name("SessionMonitor")

    OnActivityEntersForeground { AppVisibility.inFront = true }
    OnActivityEntersBackground { AppVisibility.inFront = false }

    Function("setTexts") { texts: Map<String, String> -> SessionStore.saveTexts(context, texts) }

    Function("start") { session: String ->
      AppVisibility.inFront = true // a session can only be started from our own screen
      SessionStore.start(context, session)
      SessionMonitorService.begin(context)
    }
    Function("update") { change: String ->
      val next = JSONObject(change)
      SessionStore.change(context) { plan ->
        next.keys().forEach { key -> plan.put(key, next.get(key)) }
      }
    }
    Function("stop") { ->
      SessionStore.finish(context)
      SessionMonitorService.stop(context)
    }
    Function("pass") { start: Boolean ->
      if (start) SessionMonitorService.startPass(context) else SessionMonitorService.endPass(context)
    }
    Function("ensureRunning") { ->
      val plan = SessionStore.plan(context)
      if (plan != null && !plan.over && !SessionMonitorService.alive) {
        SessionStore.add(context, "service_missing")
        SessionMonitorService.start(context)
      }
    }
    Function("events") { id: String -> SessionStore.events(context, id) }
    Function("clear") { ->
      SessionMonitorService.stop(context)
      SessionStore.clear(context)
    }

    Function("steadyClock") { ->
      mapOf("mono" to SystemClock.elapsedRealtime().toDouble(), "boot" to SessionStore.bootCount(context).toString())
    }
    Function("callActive") { -> SessionMonitorService.isCallActive(context) }

    Function("blockingStatus") { ->
      mapOf("usageAccess" to Permissions.hasUsageAccess(context), "overlay" to Permissions.canDrawOverlays(context))
    }
    Function("openUsageAccess") { -> open(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS)) }
    Function("openOverlayAccess") { ->
      open(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:${context.packageName}")))
    }
    AsyncFunction("neverBlockable") { -> NeverBlockResolver.resolve(context).all().plus(context.packageName).toList() }
  }

  private fun open(intent: Intent) {
    try {
      context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    } catch (_: Exception) {
      context.startActivity(Intent(Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
  }
}
