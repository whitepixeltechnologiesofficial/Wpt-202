import ActivityKit
import AlarmKit
import AppIntents
import Foundation
import SwiftUI

struct WptAlarmMetadata: AlarmMetadata {}

/// Hands the app's alarms to AlarmKit, which rings them in silent mode and in Focus (FR-AL-07).
/// An actor, so two updates can never overlap.
actor AlarmKitScheduler {
  static let shared = AlarmKitScheduler()

  /// iOS starts an alarm a moment after its time. Until then the alarm counts as ringing.
  private static let startDelayMs: Double = 8_000

  private struct Plan {
    let key: String
    let alarm: AppAlarm
    let schedule: Alarm.Schedule
    let signature: String
    let nextAt: Double
  }

  // MARK: sync

  func sync(_ alarms: [AppAlarm], texts: [String: String]) async throws {
    let plans = alarms.flatMap(Self.plans(for:))
    let wanted = Set(plans.map(\.key))
    let alerting = Self.alertingIds()
    let known = AlarmBook.entries

    for (key, entry) in known where !wanted.contains(key) && !entry.isSnooze {
      if alerting.contains(entry.uuid) || Self.isJustDue(entry) { continue } // it is ringing: only the mission ends it
      try? AlarmManager.shared.cancel(id: entry.uuid)
      AlarmBook.remove(key: key)
    }

    for plan in plans {
      let signature = "\(plan.signature)|\(plan.alarm.label)|\(plan.alarm.sound)|\(texts["title"] ?? "")"
      if let old = known[plan.key] {
        if alerting.contains(old.uuid) || Self.isJustDue(old) { continue }
        if old.signature == signature, Self.isKnownToSystem(old.uuid) {
          if old.nextAt != plan.nextAt {
            var moved = old
            moved.nextAt = plan.nextAt
            AlarmBook.save(moved, key: plan.key)
          }
          continue
        }
        try? AlarmManager.shared.cancel(id: old.uuid)
      }
      let uuid = UUID()
      try await Self.schedule(plan.alarm, uuid: uuid, on: plan.schedule, texts: texts)
      AlarmBook.save(
        BookEntry(alarmId: plan.alarm.id, uuid: uuid, signature: signature, nextAt: plan.nextAt, isSnooze: false),
        key: plan.key
      )
    }
  }

  func snooze(_ alarm: AppAlarm, until: Double, texts: [String: String]) async throws {
    stop(alarm.id)
    let uuid = UUID()
    try await Self.schedule(alarm, uuid: uuid, on: .fixed(Date(timeIntervalSince1970: until / 1000)), texts: texts)
    AlarmBook.save(
      BookEntry(alarmId: alarm.id, uuid: uuid, signature: "snooze", nextAt: until, isSnooze: true),
      key: "\(alarm.id)#snooze"
    )
  }

  /// The mission is done, or the alarm is snoozed inside the app.
  func stop(_ alarmId: String) {
    let alerting = Self.alertingIds()
    for (key, entry) in AlarmBook.entries where entry.alarmId == alarmId {
      if alerting.contains(entry.uuid) { try? AlarmManager.shared.stop(id: entry.uuid) }
      if entry.isSnooze {
        try? AlarmManager.shared.cancel(id: entry.uuid)
        AlarmBook.remove(key: key)
      }
    }
  }

  func clear() {
    for alarm in (try? AlarmManager.shared.alarms) ?? [] {
      if alarm.state == .alerting { try? AlarmManager.shared.stop(id: alarm.id) }
      try? AlarmManager.shared.cancel(id: alarm.id)
    }
    AlarmBook.clear()
  }

  // MARK: what is ringing

  nonisolated static func ringingAlarmIds() -> [String] {
    let alerting = alertingIds()
    let ids = AlarmBook.entries.values
      .filter { alerting.contains($0.uuid) || isJustDue($0) }
      .map(\.alarmId)
    return Array(Set(ids))
  }

  private static func alertingIds() -> Set<UUID> {
    let alarms = (try? AlarmManager.shared.alarms) ?? []
    return Set(alarms.filter { $0.state == .alerting }.map(\.id))
  }

  private static func isKnownToSystem(_ id: UUID) -> Bool {
    ((try? AlarmManager.shared.alarms) ?? []).contains { $0.id == id }
  }

  private static func isJustDue(_ entry: BookEntry) -> Bool {
    let late = AlarmBook.nowMs() - entry.nextAt
    return late >= 0 && late < startDelayMs && !AlarmBook.stoppedSince(entry.alarmId, entry.nextAt)
  }

  // MARK: one alarm → AlarmKit schedules

  private static let weekdays: [Locale.Weekday] = [
    .sunday, .monday, .tuesday, .wednesday, .thursday, .friday, .saturday,
  ]

  private static func plans(for alarm: AppAlarm) -> [Plan] {
    let next = Date(timeIntervalSince1970: alarm.nextAt / 1000)
    let fixed = Plan(key: alarm.id, alarm: alarm, schedule: .fixed(next), signature: "once \(alarm.nextAt)", nextAt: alarm.nextAt)
    let days = alarm.repeatDays.filter { (0...6).contains($0) }.sorted()
    let parts = alarm.time.split(separator: ":").compactMap { Int($0) }
    guard !days.isEmpty, parts.count == 2 else { return [fixed] }

    let time = Alarm.Schedule.Relative.Time(hour: parts[0], minute: parts[1])
    func weekly(_ list: [Int]) -> Plan {
      Plan(
        key: alarm.id,
        alarm: alarm,
        schedule: .relative(.init(time: time, repeats: .weekly(list.map { weekdays[$0] }))),
        signature: "weekly \(alarm.time) \(list)",
        nextAt: alarm.nextAt
      )
    }

    guard let skipUntil = alarm.skipUntil, skipUntil > AlarmBook.nowMs() else { return [weekly(days)] }

    // "Skip next alarm": every other day keeps repeating, and the skipped day comes back a week later,
    // so nothing is missed even if the app is not opened in between.
    let skipped = Date(timeIntervalSince1970: skipUntil / 1000)
    let skippedDay = Calendar.current.component(.weekday, from: skipped) - 1
    let others = days.filter { $0 != skippedDay }
    var result = others.isEmpty ? [] : [weekly(others)]
    if let back = Calendar.current.date(byAdding: .day, value: 7, to: skipped) {
      let at = back.timeIntervalSince1970 * 1000
      result.append(Plan(key: "\(alarm.id)#after-skip", alarm: alarm, schedule: .fixed(back), signature: "once \(at)", nextAt: at))
    }
    return result.isEmpty ? [fixed] : result
  }

  private static func schedule(
    _ alarm: AppAlarm,
    uuid: UUID,
    on schedule: Alarm.Schedule,
    texts: [String: String]
  ) async throws {
    let title = alarm.label.isEmpty ? (texts["title"] ?? "Alarm") : alarm.label
    let alert = AlarmPresentation.Alert(
      title: LocalizedStringResource(stringLiteral: title),
      stopButton: AlarmButton(
        text: LocalizedStringResource(stringLiteral: texts["stop"] ?? "Stop"),
        textColor: .white,
        systemImageName: "stop.circle"
      ),
      secondaryButton: AlarmButton(
        text: LocalizedStringResource(stringLiteral: texts["open"] ?? "Open"),
        textColor: .black,
        systemImageName: "arrow.up.forward.app"
      ),
      secondaryButtonBehavior: .custom
    )
    let attributes = AlarmAttributes<WptAlarmMetadata>(
      presentation: AlarmPresentation(alert: alert),
      metadata: WptAlarmMetadata(),
      tintColor: Color(red: 0.96, green: 0.84, blue: 0.43)
    )
    let configuration = AlarmManager.AlarmConfiguration<WptAlarmMetadata>(
      schedule: schedule,
      attributes: attributes,
      stopIntent: StopAlarmIntent(alarmId: alarm.id, systemId: uuid.uuidString),
      secondaryIntent: OpenMissionIntent(alarmId: alarm.id),
      sound: .named(alarm.sound.replacingOccurrences(of: "-", with: "_") + ".wav")
    )
    _ = try await AlarmManager.shared.schedule(id: uuid, configuration: configuration)
  }
}
