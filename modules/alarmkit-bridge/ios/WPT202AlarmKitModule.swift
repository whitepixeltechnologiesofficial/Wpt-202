import AlarmKit
import ExpoModulesCore

/// The JavaScript side is AlarmKitModule in src/native/platform.ts.
public class WPT202AlarmKitModule: Module {
  public func definition() -> ModuleDefinition {
    Name("WPT202AlarmKit")

    AsyncFunction("requestPermission") { () async -> Bool in
      let state = try? await AlarmManager.shared.requestAuthorization()
      return state == .authorized
    }

    Function("allowed") { () -> Bool in
      AlarmManager.shared.authorizationState == .authorized
    }

    AsyncFunction("sync") { (alarms: String, texts: [String: String]) async throws in
      let list = try JSONDecoder().decode([AppAlarm].self, from: Data(alarms.utf8))
      try await AlarmKitScheduler.shared.sync(list, texts: texts)
    }

    AsyncFunction("snooze") { (alarm: String, until: Double, texts: [String: String]) async throws in
      let item = try JSONDecoder().decode(AppAlarm.self, from: Data(alarm.utf8))
      try await AlarmKitScheduler.shared.snooze(item, until: until, texts: texts)
    }

    AsyncFunction("stop") { (alarmId: String) async in
      await AlarmKitScheduler.shared.stop(alarmId)
    }

    AsyncFunction("clear") { () async in
      await AlarmKitScheduler.shared.clear()
    }

    Function("ringingIds") { () -> [String] in
      AlarmKitScheduler.ringingAlarmIds()
    }

    Function("facts") { () -> String in
      AlarmBook.factsJson()
    }

    Function("acknowledge") { (seq: Int) in
      AlarmBook.acknowledge(seq)
    }
  }
}
