import AlarmKit
import Foundation

/// One alarm, exactly as the app sent it (NativeAlarm in src/native/types.ts).
struct AppAlarm: Codable {
  let id: String
  let time: String
  let repeatDays: [Int]
  let skipUntil: Double?
  let nextAt: Double
  let label: String
  let sound: String
}

/// One alarm we have handed to iOS. A single app alarm can need more than one.
struct BookEntry: Codable {
  var alarmId: String
  var uuid: UUID
  /// When this changes, the alarm is scheduled again.
  var signature: String
  /// The next ring this entry is responsible for, in milliseconds.
  var nextAt: Double
  var isSnooze: Bool
}

/// Something an alarm did while the app may have been asleep (AlarmFact in src/native/types.ts).
struct AlarmFact: Codable {
  let seq: Int
  let alarmId: String
  let type: String
  let at: Double
  let ringAt: Double
}

private struct Book: Codable {
  var entries: [String: BookEntry] = [:]
  var facts: [AlarmFact] = []
  var seq = 0
}

/// A small file next to the app's data. It is never backed up (FR-PR-08), and it can be read while
/// the phone is locked, because the Stop button works on the lock screen.
enum AlarmBook {
  private static let lock = NSLock()
  private static let maximumFacts = 200

  static func nowMs() -> Double { Date().timeIntervalSince1970 * 1000 }

  static var entries: [String: BookEntry] { read().entries }

  static func save(_ entry: BookEntry, key: String) {
    change { $0.entries[key] = entry }
  }

  static func remove(key: String) {
    change { $0.entries[key] = nil }
  }

  static func addStop(alarmId: String) {
    change { book in
      let now = nowMs()
      let ringAt = book.entries.values
        .filter { $0.alarmId == alarmId && $0.nextAt <= now }
        .map(\.nextAt)
        .max() ?? now
      book.seq += 1
      book.facts.append(AlarmFact(seq: book.seq, alarmId: alarmId, type: "stop", at: now, ringAt: ringAt))
      if book.facts.count > maximumFacts { book.facts.removeFirst(book.facts.count - maximumFacts) }
    }
  }

  static func factsJson() -> String {
    guard let data = try? JSONEncoder().encode(read().facts) else { return "[]" }
    return String(decoding: data, as: UTF8.self)
  }

  static func stoppedSince(_ alarmId: String, _ at: Double) -> Bool {
    read().facts.contains { $0.alarmId == alarmId && $0.at >= at }
  }

  static func acknowledge(_ seq: Int) {
    change { $0.facts.removeAll { $0.seq <= seq } }
  }

  static func clear() {
    change { $0 = Book() }
  }

  // MARK: file

  private static func file() throws -> URL {
    var folder = try FileManager.default
      .url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
      .appendingPathComponent("wpt-data", isDirectory: true)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    try folder.setResourceValues(values)
    return folder.appendingPathComponent("alarms.json")
  }

  private static func load() -> Book {
    guard let url = try? file(), let data = try? Data(contentsOf: url) else { return Book() }
    return (try? JSONDecoder().decode(Book.self, from: data)) ?? Book()
  }

  private static func read() -> Book {
    lock.lock()
    defer { lock.unlock() }
    return load()
  }

  private static func change(_ edit: (inout Book) -> Void) {
    lock.lock()
    defer { lock.unlock() }
    var book = load()
    edit(&book)
    guard let url = try? file(), let data = try? JSONEncoder().encode(book) else { return }
    try? data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
  }
}
