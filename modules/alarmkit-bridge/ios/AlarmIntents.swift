import AlarmKit
import AppIntents
import Foundation

/// Apple's Stop button. It cannot be taken away, so the time it was pressed is written down
/// (FR-AL-17, FR-AL-30). iOS runs this inside our app, even when the phone is locked.
public struct StopAlarmIntent: LiveActivityIntent {
  public static var title: LocalizedStringResource = "Stop alarm"
  public static var openAppWhenRun: Bool = false
  public static var isDiscoverable: Bool = false

  @Parameter(title: "Alarm")
  public var alarmId: String

  @Parameter(title: "System alarm")
  public var systemId: String

  public init() {}

  public init(alarmId: String, systemId: String) {
    self.alarmId = alarmId
    self.systemId = systemId
  }

  public func perform() async throws -> some IntentResult {
    AlarmBook.addStop(alarmId: alarmId)
    if let id = UUID(uuidString: systemId) { try? AlarmManager.shared.stop(id: id) }
    return .result()
  }
}

/// The second button: opens the app, where the mission is waiting.
public struct OpenMissionIntent: LiveActivityIntent {
  public static var title: LocalizedStringResource = "Open mission"
  public static var openAppWhenRun: Bool = true
  public static var isDiscoverable: Bool = false

  @Parameter(title: "Alarm")
  public var alarmId: String

  public init() {}

  public init(alarmId: String) {
    self.alarmId = alarmId
  }

  public func perform() async throws -> some IntentResult {
    .result()
  }
}
